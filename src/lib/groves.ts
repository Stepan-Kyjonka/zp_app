/** Výpočet stavu hájů (kapitol) pro les a přehled. */
import type { GroveState } from './forest/scene';
import { templatePages, type Calibration } from './pages';
import type { ChapterTarget, Snapshot, TreeKind } from './types';

export interface GroveRow {
  key: string;
  name: string;
  title: string;
  pages: number;
  min: number;
  max: number;
  done: boolean;
  /** Kapitola přerostla horní hranici plánu */
  over: boolean;
}

const KINDS: Record<string, TreeKind[]> = {
  uvod: ['smrk', 'kaprad'],
  zaver: ['briza', 'kaprad'],
};
const CHAPTER_KINDS: TreeKind[][] = [
  ['smrk', 'dub', 'briza'],
  ['dub', 'smrk'],
  ['jerab', 'smrk', 'briza'],
  ['dub', 'jerab'],
  ['smrk', 'briza'],
];

export function shortName(key: string, title: string): string {
  if (key === 'uvod') return 'Úvod';
  if (key === 'zaver') return 'Závěr';
  const n = key.match(/^k(\d+)$/)?.[1];
  return n ? `Kap. ${n}` : title;
}

/** Kapitoly v pořadí Úvod, Kap. 1…, Závěr (pro výběry v appce) */
export function chapterOptions(targets: ChapterTarget[]): { key: string; name: string; title: string }[] {
  const order = (k: string) => (k === 'uvod' ? 0 : k === 'zaver' ? 99 : Number(k.slice(1)) || 50);
  return [...targets].sort((a, b) => order(a.key) - order(b.key)).map((t) => ({ key: t.key, name: shortName(t.key, t.title), title: t.title }));
}

export function groveRows(snap: Snapshot | undefined, targets: ChapterTarget[], cal: Calibration): GroveRow[] {
  if (!snap) return [];
  const byKey = new Map(targets.map((t) => [t.key, t]));
  return snap.stats.sections.map((s) => {
    const t = byKey.get(s.key);
    const pages = templatePages(s, cal);
    const min = t?.min ?? 0;
    const max = t?.max ?? 0;
    return { key: s.key, name: shortName(s.key, s.title), title: s.title, pages, min, max, done: t?.done ?? false, over: max > 0 && pages > max + 0.5 };
  });
}

export function toGroveStates(rows: GroveRow[]): GroveState[] {
  let ch = 0;
  return rows.map((r) => ({
    key: r.key,
    name: r.name,
    fill: r.min > 0 ? r.pages / r.min : 0,
    kinds: KINDS[r.key] ?? CHAPTER_KINDS[ch++ % CHAPTER_KINDS.length],
  }));
}

/** Strany těla započtené do progressu: každá kapitola nejvýš do horní hranice plánu. */
export function cappedPages(rows: GroveRow[]): number {
  return rows.reduce((a, r) => a + Math.min(r.pages, r.max || r.pages), 0);
}
