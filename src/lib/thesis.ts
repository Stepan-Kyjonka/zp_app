/**
 * Diplomka v appce: načtení .docx, uložení snapshotu, cíle kapitol a kalibrace.
 */
import { liveQuery } from 'dexie';
import { db, kvGet, kvSet } from './db';
import { parseInWorker } from './docx/client';
import { DEFAULT_CHARS_PER_PAGE, templatePages, type Calibration } from './pages';
import type { ChapterTarget, DocStats, SectionStats, Snapshot } from './types';
import { syncDocXp } from './xp';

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

/** Rozložení rozsahu z profilu projektu (stran šablony) */
export const PROFILE_TARGETS: Record<string, [number, number]> = {
  uvod: [4, 5],
  k1: [13, 15],
  k2: [8, 10],
  k3: [12, 15],
  k4: [10, 12],
  zaver: [2, 2],
};

/**
 * Výchozí cíle kapitol, když je uživatel ještě nezadal: plán z profilu projektu.
 * Kapitoly navíc (k5…) dostanou rovnoměrný díl zbytku rozsahu (±10 %).
 */
export function defaultTargets(sections: SectionStats[], total = DEFAULT_SCOPE.target): ChapterTarget[] {
  const planned = sections.filter((s) => PROFILE_TARGETS[s.key]);
  const plannedMid = planned.reduce((a, s) => a + (PROFILE_TARGETS[s.key][0] + PROFILE_TARGETS[s.key][1]) / 2, 0);
  const extra = sections.filter((s) => !PROFILE_TARGETS[s.key]);
  const each = extra.length ? Math.max(2, (total - plannedMid) / extra.length) : 0;
  return sections.map((s) => {
    const p = PROFILE_TARGETS[s.key];
    if (p) return { key: s.key, title: s.title, min: p[0], max: p[1], done: false };
    return { key: s.key, title: s.title, min: Math.round(each * 0.9), max: Math.round(each * 1.1), done: false };
  });
}

/**
 * Doplní chybějící kapitoly a aktualizuje názvy. Cíle, které uživatel upravil (custom),
 * nepřepisuje; ostatní srovná s výchozím plánem. Příznak „hotová“ zůstává.
 */
export async function syncChapters(stats: DocStats): Promise<void> {
  const scopeT = (await kvGet<ScopeTarget>('scope')) ?? DEFAULT_SCOPE;
  const defaults = defaultTargets(stats.sections, scopeT.target);
  await db.transaction('rw', db.chapters, async () => {
    for (const d of defaults) {
      const existing = await db.chapters.get(d.key);
      if (!existing) {
        await db.chapters.add(d);
        continue;
      }
      const patch: Partial<ChapterTarget> = {};
      if (existing.title !== d.title) patch.title = d.title;
      if (!existing.custom && (existing.min !== d.min || existing.max !== d.max)) Object.assign(patch, { min: d.min, max: d.max });
      if (Object.keys(patch).length) await db.chapters.update(d.key, patch);
    }
  });
}

/** Ruční úprava cíle kapitoly (Nastavení) */
export async function setChapterTarget(key: string, min: number, max: number): Promise<void> {
  if (!(min >= 0 && max >= min && max <= 100)) throw new Error('Cíl musí být 0–100 stran a minimum nejvýš maximum.');
  await db.chapters.update(key, { min, max, custom: true });
  await syncDocXp();
}

/** Vrátí cíle všech kapitol na výchozí plán z profilu. */
export async function resetChapterTargets(): Promise<void> {
  const latest = await db.snapshots.orderBy('takenAt').last();
  await db.chapters.toCollection().modify((c) => {
    delete c.custom;
  });
  if (latest) await syncChapters(latest.stats);
}

export async function saveScope(s: ScopeTarget): Promise<void> {
  if (!(s.min > 0 && s.min <= s.target && s.target <= s.max && s.max <= 300)) throw new Error('Rozsah musí splňovat minimum ≤ cíl ≤ maximum.');
  await kvSet('scope', s);
}

export interface IngestResult {
  snapshot: Snapshot;
  changed: boolean;
}

/** Načte soubor, rozparsuje ve Workeru a uloží snapshot (jen když se něco změnilo). */
export async function ingestFile(file: File): Promise<IngestResult> {
  if (!/\.docx$/i.test(file.name)) throw new Error('Vyber prosím dokument Wordu (.docx).');
  let stats: DocStats;
  try {
    stats = await parseInWorker(await file.arrayBuffer());
  } catch (e) {
    // Chyby parseru (fflate, XML) jsou anglicky a technické
    const msg = e instanceof Error ? e.message : '';
    throw new Error(/zip/i.test(msg) ? 'Soubor není platný dokument Wordu (.docx). Není poškozený nebo zamčený heslem?' : `Dokument se nepodařilo přečíst${msg && !/^[\x00-\x7F]*$/.test(msg) ? `: ${msg}` : '.'}`);
  }
  const prev = await db.snapshots.orderBy('takenAt').last();
  const snapshot: Snapshot = { takenAt: Date.now(), fileModified: file.lastModified, fileName: file.name, stats };
  const same =
    prev &&
    prev.fileModified === file.lastModified &&
    prev.stats.paragraphHashes.join() === stats.paragraphHashes.join();
  if (!same) snapshot.id = await db.snapshots.add(snapshot);
  await syncChapters(stats);
  await syncDocXp();
  return { snapshot: same ? prev : snapshot, changed: !same };
}

export async function saveCalibration(cal: Calibration): Promise<void> {
  await kvSet('calibration', cal);
  await syncDocXp();
}

/** Strany šablony celého těla */
export function bodyPages(stats: DocStats, cal: Calibration): number {
  return templatePages(stats.body, cal);
}
