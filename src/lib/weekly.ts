/**
 * Týdenní přehled (po–ne): hodiny po dnech a druzích práce, přírůstek stran
 * po kapitolách, nejlepší den, XP a nové stromy v lese.
 * Čisté funkce – testovatelné bez databáze.
 */
import { compare, type Progress, ZERO } from './diff';
import { groveRows } from './groves';
import type { Calibration } from './pages';
import { treeSize, type TreeSize } from './forest/plant';
import { dayKey } from './time';
import { WORK_KINDS, type ChapterTarget, type Session, type Snapshot, type WorkKind, type XpEvent } from './types';


/** Pondělí 0:00 týdne, ve kterém leží `d` (lokální čas). */
export function weekStartOf(d: Date): Date {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  x.setDate(x.getDate() - ((x.getDay() + 6) % 7));
  return x;
}

/** Posun o celé týdny (bezpečný přes změnu času – přes kalendářní dny). */
export function addWeeks(d: Date, n: number): Date {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  x.setDate(x.getDate() + n * 7);
  return x;
}

export interface DayRow {
  key: string;
  date: Date;
  minutes: number;
  byKind: Record<WorkKind, number>;
}

export interface ChapterDelta {
  key: string;
  name: string;
  before: number;
  after: number;
  delta: number;
}

export interface WeekSummary {
  start: Date;
  /** Konec (výlučně) = další pondělí */
  end: Date;
  days: DayRow[];
  minutes: number;
  /** Dny s aspoň 15 min soustředění */
  workDays: number;
  sessions: number;
  blocks: number;
  /** Minuty po druzích práce v pevném pořadí palety */
  kinds: { kind: WorkKind; minutes: number }[];
  bestDay?: DayRow;
  xp: number;
  /** Rozdíl dokumentu za týden (undefined = žádná uložená verze v týdnu) */
  doc?: Progress & { chapters: ChapterDelta[] };
  /** Stromy zasazené v týdnu podle velikosti */
  trees: Record<TreeSize, number>;
}

export interface WeekInput {
  start: Date;
  sessions: Session[];
  /** Snapshoty – stačí poslední před týdnem a ty v týdnu */
  snapshots: Snapshot[];
  xp: XpEvent[];
  targets: ChapterTarget[];
  cal: Calibration;
}

/** Stejné pravidlo jako u prognózy: pracovní den = aspoň 15 min. */
const WORKDAY_MIN = 15;

/** Den sezení = den, kdy skončilo (sezení se dělí o půlnoci). */
const sessionTime = (s: Session) => s.endedAt ?? s.startedAt;

function emptyKinds(): Record<WorkKind, number> {
  return Object.fromEntries(WORK_KINDS.map((k) => [k.id, 0])) as Record<WorkKind, number>;
}

/** Minuty sezení po druzích; zbytek bez druhu připadne převažujícímu druhu. */
export function kindSplit(s: Session): Partial<Record<WorkKind, number>> {
  const km = { ...(s.kindMinutes ?? {}) };
  const sum = Object.values(km).reduce((a, b) => a + (b ?? 0), 0);
  const rest = s.focusMinutes - sum;
  if (rest > 0.5) km[s.kind] = (km[s.kind] ?? 0) + rest;
  return km;
}

export function weekSummary(i: WeekInput): WeekSummary {
  const start = weekStartOf(i.start);
  const end = addWeeks(start, 1);
  const from = start.getTime();
  const to = end.getTime();

  const days: DayRow[] = [];
  for (let n = 0; n < 7; n++) {
    const date = new Date(start.getFullYear(), start.getMonth(), start.getDate() + n);
    days.push({ key: dayKey(date), date, minutes: 0, byKind: emptyKinds() });
  }
  const byKey = new Map(days.map((d) => [d.key, d]));

  const inWeek = i.sessions.filter((s) => sessionTime(s) >= from && sessionTime(s) < to && s.focusMinutes > 0);
  const trees: Record<TreeSize, number> = { 0: 0, 1: 0, 2: 0, 3: 0 };
  for (const s of inWeek) {
    const d = byKey.get(dayKey(new Date(sessionTime(s))));
    if (!d) continue;
    d.minutes += s.focusMinutes;
    for (const [k, m] of Object.entries(kindSplit(s))) d.byKind[k as WorkKind] += m ?? 0;
    trees[treeSize(s.focusMinutes)]++;
  }

  const minutes = days.reduce((a, d) => a + d.minutes, 0);
  const kinds = WORK_KINDS.map((k) => ({ kind: k.id, minutes: days.reduce((a, d) => a + d.byKind[k.id], 0) }));
  const best = days.reduce<DayRow | undefined>((b, d) => (d.minutes > 0 && (!b || d.minutes > b.minutes) ? d : b), undefined);

  return {
    start,
    end,
    days,
    minutes,
    workDays: days.filter((d) => d.minutes >= WORKDAY_MIN).length,
    sessions: inWeek.length,
    blocks: inWeek.reduce((a, s) => a + s.blocks, 0),
    kinds,
    bestDay: best,
    xp: i.xp.filter((e) => e.at >= from && e.at < to).reduce((a, e) => a + e.amount, 0),
    doc: docDelta(i.snapshots, from, to, i.targets, i.cal),
    trees,
  };
}

/**
 * Rozdíl dokumentu za týden: od poslední verze před pondělím (jinak první
 * v týdnu – připojení rozepsané práce se nepočítá jako výkon) po poslední v týdnu.
 */
export function docDelta(snaps: Snapshot[], from: number, to: number, targets: ChapterTarget[], cal: Calibration): WeekSummary['doc'] {
  const sorted = [...snaps].sort((a, b) => a.takenAt - b.takenAt);
  const inWeek = sorted.filter((s) => s.takenAt >= from && s.takenAt < to);
  if (!inWeek.length) return undefined;
  const base = [...sorted].reverse().find((s) => s.takenAt < from) ?? inWeek[0];
  const last = inWeek[inWeek.length - 1];
  const p = base === last ? ZERO : compare(base, last, cal);
  const before = new Map(groveRows(base, targets, cal).map((r) => [r.key, r.pages]));
  const chapters = groveRows(last, targets, cal).map((r) => {
    const b = before.get(r.key) ?? 0;
    return { key: r.key, name: r.name, before: b, after: r.pages, delta: r.pages - b };
  });
  return { ...p, chapters };
}

/** Čitelné trvání: „3 h 20 min“, „45 min“ */
export function hoursText(min: number): string {
  const m = Math.round(min);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  const r = m % 60;
  return r ? `${h} h ${r} min` : `${h} h`;
}

/** Čisté kroky osy hodin: 1, 2, 3, 4, 6, 8, 10, 12 h… */
export function axisMaxHours(maxMinutes: number): { max: number; step: number } {
  const h = Math.max(1, maxMinutes / 60);
  const step = h <= 4 ? 1 : h <= 8 ? 2 : 4;
  return { max: Math.ceil(h / step) * step, step };
}


export interface WeekPoint {
  start: Date;
  minutes: number;
  workDays: number;
}

/**
 * Trend po týdnech: `count` týdnů končících týdnem `last` (včetně).
 * Pracovní den = aspoň 15 min, stejně jako v týdenním přehledu.
 */
export function weeksTrend(sessions: Session[], last: Date, count: number): WeekPoint[] {
  const first = addWeeks(weekStartOf(last), -(count - 1));
  const out: WeekPoint[] = Array.from({ length: count }, (_, i) => ({ start: addWeeks(first, i), minutes: 0, workDays: 0 }));
  const idx = new Map(out.map((w, i) => [dayKey(w.start), i]));
  const perDay = new Map<string, number>();
  for (const s of sessions) {
    if (s.focusMinutes <= 0) continue;
    const t = new Date(sessionTime(s));
    const i = idx.get(dayKey(weekStartOf(t)));
    if (i === undefined) continue;
    out[i].minutes += s.focusMinutes;
    const dk = dayKey(t);
    perDay.set(dk, (perDay.get(dk) ?? 0) + s.focusMinutes);
  }
  for (const [dk, m] of perDay) {
    if (m < WORKDAY_MIN) continue;
    const [y, mo, d] = dk.split('-').map(Number);
    const i = idx.get(dayKey(weekStartOf(new Date(y, mo - 1, d))));
    if (i !== undefined) out[i].workDays++;
  }
  return out;
}
