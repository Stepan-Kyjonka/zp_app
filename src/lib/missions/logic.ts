/**
 * Mise: milníky harmonogramu a úkoly. Čisté funkce (bez databáze).
 * Princip: žádné tresty. Úkol po termínu jen jemně označíme, milník po termínu
 * dá menší odměnu (100 místo 250 XP).
 */
import { daysBetween } from '../time';
import type { Mission, MissionSize } from '../types';

export const SIZE_LABEL: Record<MissionSize, string> = {
  maly: 'Malý',
  stredni: 'Střední',
  velky: 'Velký',
  milnik: 'Milník',
};

export const TASK_XP: Record<Exclude<MissionSize, 'milnik'>, number> = { maly: 20, stredni: 50, velky: 100 };
export const MILESTONE_XP = { onTime: 250, late: 100 };

/** 'YYYY-MM-DD' → lokální půlnoc */
export function parseDay(s: string): Date {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}

/** Dní do termínu (záporné = po termínu). undefined = bez termínu. */
export function daysLeft(m: Pick<Mission, 'due'>, now: Date): number | undefined {
  return m.due ? daysBetween(now, parseDay(m.due)) : undefined;
}

/** Splněno nejpozději v den termínu */
export function onTime(m: Mission): boolean {
  if (!m.due || !m.doneAt) return true;
  return daysBetween(new Date(m.doneAt), parseDay(m.due)) >= 0;
}

/** Kolik XP mise dá (nebo dala) při splnění. */
export function missionXp(m: Mission, doneAt = m.doneAt ?? Date.now()): number {
  if (m.size === 'milnik') return onTime({ ...m, doneAt }) ? MILESTONE_XP.onTime : MILESTONE_XP.late;
  return TASK_XP[m.size];
}

/** „dnes“, „zítra“, „za 5 dní“, „2 dny po termínu“ */
export function dueText(days: number | undefined): string {
  if (days === undefined) return 'bez termínu';
  if (days === 0) return 'dnes';
  if (days === 1) return 'zítra';
  if (days === -1) return 'včera';
  if (days > 0) return `za ${days} ${days < 5 ? 'dny' : 'dní'}`;
  const n = -days;
  return `${n} ${n < 5 ? 'dny' : 'dní'} po termínu`;
}

/** Otevřené podle termínu (bez termínu na konec), pak podle vzniku. */
export function sortOpen(list: Mission[]): Mission[] {
  return [...list].sort((a, b) => {
    if (a.due !== b.due) return !a.due ? 1 : !b.due ? -1 : a.due.localeCompare(b.due);
    return a.createdAt - b.createdAt;
  });
}

export interface Rhythm {
  state: 'skluz' | 'v-planu' | 'predstih';
  days: number;
  text: string;
}

/**
 * Rytmus oproti harmonogramu (jen milníky):
 * - otevřený milník po termínu → skluz o nejstarší zpoždění,
 * - jinak naposledy splněný milník před termínem → předstih,
 * - jinak v plánu.
 */
export function rhythm(missions: Mission[], now: Date): Rhythm {
  const ms = missions.filter((m) => m.size === 'milnik' && m.due);
  const overdue = ms.filter((m) => !m.done).map((m) => -(daysLeft(m, now) ?? 0)).filter((d) => d > 0);
  if (overdue.length) {
    const d = Math.max(...overdue);
    return { state: 'skluz', days: d, text: `skluz ${d} ${d === 1 ? 'den' : d < 5 ? 'dny' : 'dní'}` };
  }
  const last = ms.filter((m) => m.done && m.doneAt).sort((a, b) => b.doneAt! - a.doneAt!)[0];
  const early = last ? daysBetween(new Date(last.doneAt!), parseDay(last.due!)) : 0;
  if (early > 0) return { state: 'predstih', days: early, text: `předstih ${early} ${early === 1 ? 'den' : early < 5 ? 'dny' : 'dní'}` };
  return { state: 'v-planu', days: 0, text: 'v plánu' };
}

/** Podíl splněných milníků 0–1 (pro celkový progress, 15 %) */
export function milestoneShare(missions: Mission[]): number {
  const ms = missions.filter((m) => m.size === 'milnik');
  return ms.length ? ms.filter((m) => m.done).length / ms.length : 0;
}

/** Harmonogram z profilu projektu (schváleno 29. 11. 2026). Neurčité termíny = konec období. */
export const DEFAULT_MILESTONES: Omit<Mission, 'createdAt' | 'done'>[] = [
  { title: 'Zdroje', due: '2026-11-30', size: 'milnik' },
  { title: 'Experiment Meta Ads', due: '2026-12-31', size: 'milnik', tag: 'meta-ads', note: 'během prosince' },
  { title: 'Všechny kapitoly napsané', due: '2027-02-28', size: 'milnik' },
  { title: 'Kontrola firmou', due: '2027-03-07', size: 'milnik', note: 'začátek března' },
  { title: 'Odevzdání', due: '2027-03-31', size: 'milnik', tag: 'odevzdani', note: 'pracovní termín, neověřený · tvrdá hranice 28. 4. 2027' },
];

/** Návrhy úkolů na jedno klepnutí (dlouhé opravy jsou plnohodnotné mise) */
export const TASK_IDEAS: { title: string; size: Exclude<MissionSize, 'milnik'> }[] = [
  { title: 'Doplnit strany u přímých citací', size: 'maly' },
  { title: 'Zkontrolovat literaturu podle APA 7', size: 'stredni' },
  { title: 'Přepsat část, která nedává smysl', size: 'stredni' },
  { title: 'Propojit teorii s praxí (1 odstavec)', size: 'maly' },
  { title: 'Korektura celé kapitoly', size: 'velky' },
  { title: 'Zkrátit kapitolu na plánovaný rozsah', size: 'velky' },
];
