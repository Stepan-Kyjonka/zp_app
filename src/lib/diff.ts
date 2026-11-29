/**
 * Rozdíly mezi snapshoty: kolik jsem dnes napsal a upravil.
 * Bez textu – jen z čísel a otisků odstavců.
 */
import { templatePages, type Calibration } from './pages';
import type { Snapshot } from './types';

export interface Progress {
  wordsDelta: number;
  pagesDelta: number;
  /** Odhad upravených odstavců (otisk zmizel a nahradil ho jiný) */
  revised: number;
  /** Odhad nově přidaných odstavců */
  added: number;
  /** Odhad smazaných odstavců (beze ztráty XP – i mazání je práce) */
  removed: number;
}

export const ZERO: Progress = { wordsDelta: 0, pagesDelta: 0, revised: 0, added: 0, removed: 0 };

/** Porovná dva snapshoty. */
export function compare(base: Snapshot, latest: Snapshot, cal: Calibration): Progress {
  const before = new Set(base.stats.paragraphHashes);
  const after = new Set(latest.stats.paragraphHashes);
  let fresh = 0;
  for (const h of after) if (!before.has(h)) fresh++;
  let gone = 0;
  for (const h of before) if (!after.has(h)) gone++;
  // Odstavec, který zmizel a místo něj je jiný, bereme jako úpravu
  const revised = Math.min(fresh, gone);
  return {
    wordsDelta: latest.stats.body.words - base.stats.body.words,
    pagesDelta: templatePages(latest.stats.body, cal) - templatePages(base.stats.body, cal),
    revised,
    added: fresh - revised,
    removed: gone - revised,
  };
}

/**
 * Výchozí bod pro „dnes“: poslední snapshot před začátkem dne.
 * Když žádný není (první připojení), bere se první dnešní – připojení
 * rozepsané práce se tedy nepočítá jako dnešní výkon.
 */
export function baselineFor(snapshots: Snapshot[], dayStart: number): Snapshot | undefined {
  const sorted = [...snapshots].sort((a, b) => a.takenAt - b.takenAt);
  let base: Snapshot | undefined;
  for (const s of sorted) {
    if (s.takenAt < dayStart) base = s;
    else break;
  }
  return base ?? sorted.find((s) => s.takenAt >= dayStart);
}

export function startOfDay(d: Date): number {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

export function progressSince(snapshots: Snapshot[], dayStart: number, cal: Calibration): Progress {
  if (!snapshots.length) return ZERO;
  const base = baselineFor(snapshots, dayStart);
  const latest = snapshots.reduce((a, b) => (b.takenAt > a.takenAt ? b : a));
  return base && latest.takenAt >= dayStart ? compare(base, latest, cal) : ZERO;
}
