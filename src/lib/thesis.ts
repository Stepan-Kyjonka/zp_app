/**
 * Diplomka v appce: načtení .docx, uložení snapshotu, cíle kapitol a kalibrace.
 */
import { liveQuery } from 'dexie';
import { db, kvGet, kvSet } from './db';
import { parseInWorker } from './docx/client';
import { DEFAULT_CHARS_PER_PAGE, templatePages, type Calibration } from './pages';
import type { ChapterTarget, DocStats, SectionStats, Snapshot } from './types';

/** Cílový rozsah celé práce (strany šablony, Úvod–Závěr) */
export interface ScopeTarget {
  min: number;
  target: number;
  max: number;
}
export const DEFAULT_SCOPE: ScopeTarget = { min: 45, target: 55, max: 65 };

export const latestSnapshot = liveQuery(() => db.snapshots.orderBy('takenAt').last());
/** Snapshoty za poslední 3 dny + jeden starší (výchozí bod pro „dnes“) */
export const recentSnapshots = liveQuery(async () => {
  const since = Date.now() - 3 * 86_400_000;
  const recent = await db.snapshots.where('takenAt').above(since).toArray();
  const before = await db.snapshots.where('takenAt').belowOrEqual(since).last();
  return before ? [before, ...recent] : recent;
});
export const chapterTargets = liveQuery(() => db.chapters.toArray());
export const calibration = liveQuery(
  async () => (await kvGet<Calibration>('calibration')) ?? { charsPerPage: DEFAULT_CHARS_PER_PAGE },
);
export const scope = liveQuery(async () => (await kvGet<ScopeTarget>('scope')) ?? DEFAULT_SCOPE);

/**
 * Výchozí cíle kapitol, když je uživatel ještě nezadal:
 * Úvod 4–5, Závěr 2, zbytek rozsahu rovnoměrně mezi číslované kapitoly (±10 %).
 */
export function defaultTargets(sections: SectionStats[], total = DEFAULT_SCOPE.target): ChapterTarget[] {
  const numbered = sections.filter((s) => /^k\d+$/.test(s.key));
  const each = numbered.length ? (total - 4.5 - 2) / numbered.length : 0;
  return sections.map((s) => {
    if (s.key === 'uvod') return { key: s.key, title: s.title, min: 4, max: 5, done: false };
    if (s.key === 'zaver') return { key: s.key, title: s.title, min: 2, max: 2, done: false };
    return { key: s.key, title: s.title, min: Math.round(each * 0.9), max: Math.round(each * 1.1), done: false };
  });
}

/** Doplní chybějící kapitoly a aktualizuje názvy; uživatelem nastavené cíle nepřepisuje. */
export async function syncChapters(stats: DocStats): Promise<void> {
  const scopeT = (await kvGet<ScopeTarget>('scope')) ?? DEFAULT_SCOPE;
  const defaults = defaultTargets(stats.sections, scopeT.target);
  await db.transaction('rw', db.chapters, async () => {
    for (const d of defaults) {
      const existing = await db.chapters.get(d.key);
      if (existing) {
        if (existing.title !== d.title) await db.chapters.update(d.key, { title: d.title });
      } else {
        await db.chapters.add(d);
      }
    }
  });
}

export interface IngestResult {
  snapshot: Snapshot;
  changed: boolean;
}

/** Načte soubor, rozparsuje ve Workeru a uloží snapshot (jen když se něco změnilo). */
export async function ingestFile(file: File): Promise<IngestResult> {
  if (!/\.docx$/i.test(file.name)) throw new Error('Vyber prosím dokument Wordu (.docx).');
  const stats = await parseInWorker(await file.arrayBuffer());
  const prev = await db.snapshots.orderBy('takenAt').last();
  const snapshot: Snapshot = { takenAt: Date.now(), fileModified: file.lastModified, fileName: file.name, stats };
  const same =
    prev &&
    prev.fileModified === file.lastModified &&
    prev.stats.paragraphHashes.join() === stats.paragraphHashes.join();
  if (!same) snapshot.id = await db.snapshots.add(snapshot);
  await syncChapters(stats);
  return { snapshot: same ? prev : snapshot, changed: !same };
}

export async function saveCalibration(cal: Calibration): Promise<void> {
  await kvSet('calibration', cal);
}

/** Strany šablony celého těla */
export function bodyPages(stats: DocStats, cal: Calibration): number {
  return templatePages(stats.body, cal);
}
