/**
 * Celkový progress k odevzdání, prognóza a „kořeny“ (hodiny a dny práce).
 * Čisté funkce – testovatelné bez databáze.
 *
 * progress = 60 % × rozsah těla (strany / cíl; každá kapitola nejvýš do horní hranice plánu)
 *          + 25 % × kapitoly označené jako hotové (vážené cílem rozsahu)
 *          + 15 % × splněné milníky harmonogramu
 */
import { cappedPages, groveRows, type GroveRow } from './groves';
import type { Calibration } from './pages';
import { dayKey, daysBetween } from './time';
import type { ChapterTarget, Session, Snapshot } from './types';

export const WEIGHTS = { pages: 0.6, chapters: 0.25, milestones: 0.15 };

export interface OverallProgress {
  /** 0–1 */
  total: number;
  pages: { share: number; value: number; target: number };
  chapters: { share: number; done: number; count: number };
  milestones: { share: number; done: number; count: number };
}

export function overallProgress(rows: GroveRow[], scopeTarget: number, milestones: { done: number; count: number }): OverallProgress {
  const pagesValue = cappedPages(rows);
  const pagesShare = scopeTarget > 0 ? Math.min(1, pagesValue / scopeTarget) : 0;
  const weight = (r: GroveRow) => (r.min + r.max) / 2 || 1;
  const allW = rows.reduce((a, r) => a + weight(r), 0);
  const doneW = rows.filter((r) => r.done).reduce((a, r) => a + weight(r), 0);
  const chShare = allW ? doneW / allW : 0;
  const msShare = milestones.count ? milestones.done / milestones.count : 0;
  return {
    total: WEIGHTS.pages * pagesShare + WEIGHTS.chapters * chShare + WEIGHTS.milestones * msShare,
    pages: { share: pagesShare, value: pagesValue, target: scopeTarget },
    chapters: { share: chShare, done: rows.filter((r) => r.done).length, count: rows.length },
    milestones: { share: msShare, ...milestones },
  };
}

/** Započtené strany (s horní hranicí kapitol) v daném snapshotu */
export function snapshotPages(s: Snapshot, targets: ChapterTarget[], cal: Calibration): number {
  return cappedPages(groveRows(s, targets, cal));
}

/** Pracovní den = aspoň 15 min soustředění nebo uložená změna v dokumentu. */
export const WORKDAY_MIN_MINUTES = 15;

export function workDays(sessions: Session[], snapshots: Snapshot[], from: number, to: number): Set<string> {
  const minutes = new Map<string, number>();
  for (const s of sessions) {
    const t = s.endedAt ?? s.startedAt;
    if (t < from || t > to) continue;
    const k = dayKey(new Date(t));
    minutes.set(k, (minutes.get(k) ?? 0) + s.focusMinutes);
  }
  const days = new Set([...minutes].filter(([, m]) => m >= WORKDAY_MIN_MINUTES).map(([k]) => k));
  for (const s of snapshots) if (s.takenAt >= from && s.takenAt <= to) days.add(dayKey(new Date(s.takenAt)));
  return days;
}

export type ForecastState = 'stihas' | 'tesne' | 'skluz' | 'malo-dat' | 'hotovo';

export interface Forecast {
  state: ForecastState;
  /** Kalendářní dny rezervy (+) nebo skluzu (−) */
  reserveDays: number;
  daysLeft: number;
  /** Strany za pracovní den (posledních až 28 dní) */
  pace: number;
  /** Podíl pracovních dní v okně (tvůj rytmus) */
  workRatio: number;
  workDaysInWindow: number;
  remainingPages: number;
  /** Kolik pracovních dní přidat do termínu (jen při skluzu) */
  extraWorkDays: number;
  /** Odhad, kdy bude rozsah hotový (ms) */
  finishAt?: number;
  text: string;
  hint?: string;
}

export const WINDOW_DAYS = 28;
export const MIN_WORKDAYS = 3;
export const TIGHT_DAYS = 7;

const dny = (n: number) => (n === 1 ? 'den' : n >= 2 && n <= 4 ? 'dny' : 'dní');
/** „každé 2 týdny“, „každých 5 týdnů“ */
const kazdeTydny = (n: number) => (n <= 4 ? `každé ${n} týdny` : `každých ${n} týdnů`);
const pracovni = (n: number) => (n === 1 ? 'pracovní den' : n >= 2 && n <= 4 ? 'pracovní dny' : 'pracovních dní');

export interface ForecastInput {
  now: Date;
  deadline: Date;
  target: number;
  pagesNow: number;
  /** Započtené strany na začátku okna */
  pagesAtStart: number;
  /** Začátek okna (nejvýš 28 dní zpět, nebo první data) */
  windowStart: Date;
  workDaysInWindow: number;
}

/**
 * Prognóza: průměrné tempo (strany za pracovní den) × pracovní dny do termínu
 * podle skutečného rytmu (podíl pracovních dní v posledních týdnech).
 */
export function forecast(i: ForecastInput): Forecast {
  const daysLeft = Math.max(0, daysBetween(i.now, i.deadline));
  const remainingPages = Math.max(0, i.target - i.pagesNow);
  const windowDays = Math.max(1, daysBetween(i.windowStart, i.now) + 1);
  const wd = i.workDaysInWindow;
  const base = { daysLeft, remainingPages, workDaysInWindow: wd, extraWorkDays: 0 };

  if (remainingPages <= 0.05) {
    return { ...base, state: 'hotovo', reserveDays: daysLeft, pace: 0, workRatio: 0, text: 'Cílový rozsah je napsaný.', hint: 'Zbývá dotáhnout kapitoly, korekturu a milníky.' };
  }
  if (wd < MIN_WORKDAYS) {
    return {
      ...base,
      state: 'malo-dat',
      reserveDays: 0,
      pace: 0,
      workRatio: 0,
      text: `Prognóza se rozjede po ${MIN_WORKDAYS} pracovních dnech (zatím ${wd}).`,
      hint: 'Počítá se z přírůstku stran a dní, kdy pracuješ.',
    };
  }
  const workRatio = Math.min(1, wd / windowDays);
  const pace = (i.pagesNow - i.pagesAtStart) / wd;
  const availableWork = daysLeft * workRatio;
  if (pace <= 0.01) {
    return {
      ...base,
      state: 'skluz',
      reserveDays: -daysLeft,
      pace: Math.max(0, pace),
      workRatio,
      text: 'V posledních týdnech rozsah nepřibyl.',
      hint: 'Korektura a krácení se do rozsahu nepočítají, ale jsou to plnohodnotné mise. Prognóza se srovná, až zase přibydou strany.',
    };
  }
  const neededWork = remainingPages / pace;
  const reserveDays = Math.round((availableWork - neededWork) / workRatio);
  const finishAt = i.now.getTime() + (neededWork / workRatio) * 86_400_000;
  if (reserveDays >= TIGHT_DAYS) {
    return { ...base, state: 'stihas', reserveDays, pace, workRatio, finishAt, text: `Rezerva ${reserveDays} ${dny(reserveDays)} při současném tempu.` };
  }
  if (reserveDays >= 0) {
    return {
      ...base,
      state: 'tesne',
      reserveDays,
      pace,
      workRatio,
      finishAt,
      text: `Rezerva jen ${reserveDays} ${dny(reserveDays)}.`,
      hint: 'Stačí málo: jeden pracovní den navíc za měsíc rezervu vrátí.',
    };
  }
  const extra = Math.ceil(neededWork - availableWork);
  const weeks = Math.max(1, Math.round(daysLeft / 7));
  const perWeek = extra / weeks;
  const hint =
    perWeek <= 0.5
      ? `Přidej asi ${extra} ${pracovni(extra)} do termínu, třeba 1 den navíc ${kazdeTydny(Math.max(2, Math.round(weeks / extra)))}.`
      : `Přidej asi ${extra} ${pracovni(extra)} do termínu (zhruba ${Math.ceil(perWeek)} týdně), nebo zvaž rezervní termín.`;
  return { ...base, state: 'skluz', reserveDays, pace, workRatio, finishAt, extraWorkDays: extra, text: `Při současném tempu chybí asi ${-reserveDays} ${dny(-reserveDays)}.`, hint };
}

export interface Roots {
  minutes: number;
  days: number;
  /** Letokruhy = týdny (po–ne), ve kterých jsi pracoval aspoň 1 den */
  rings: number;
}

/** Pondělí týdne jako klíč */
export function weekKey(d: Date): string {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  x.setDate(x.getDate() - ((x.getDay() + 6) % 7));
  return dayKey(x);
}

export function roots(sessions: Session[], snapshots: Snapshot[] = []): Roots {
  const days = workDays(sessions, snapshots, 0, Number.MAX_SAFE_INTEGER);
  const weeks = new Set([...days].map((k) => weekKey(new Date(`${k}T12:00:00`))));
  return { minutes: sessions.reduce((a, s) => a + s.focusMinutes, 0), days: days.size, rings: weeks.size };
}
