/**
 * XP z dokumentu a kapitol (účetní kniha `xp`, každé připsání má odkaz):
 * - upravený odstavec +2, strop 60 / den       (ref doc:<den>:revize)
 * - přírůstek 100 slov +3, strop 60 / den       (ref doc:<den>:slova)
 * - kapitola dosáhne minima rozsahu +200, jednou (ref kapitola-min:<klíč>)
 * - kapitola označená jako hotová +300          (ref kapitola-hotova:<klíč>)
 * Denní XP z dokumentu během dne neklesá: mazání a krácení nejsou ztráta.
 */
import { liveQuery } from 'dexie';
import { db as defaultDb, type YggdrasilDB } from './db';
import { progressSince, startOfDay } from './diff';
import { groveRows } from './groves';
import { DEFAULT_CHARS_PER_PAGE, type Calibration } from './pages';
import { dayKey } from './time';
import type { XpEvent } from './types';

export const DOC_XP = { perRevision: 2, per100Words: 3, dailyCap: 60 };
export const CHAPTER_XP = { minReached: 200, done: 300 };

export const SOURCE_LABEL: Record<string, string> = {
  cas: 'Čas soustředění',
  blok: 'Dokončené bloky',
  'cas-rucne': 'Ručně doplněný čas',
  revize: 'Upravené odstavce',
  slova: 'Přírůstek slov',
  'kapitola-rozsah': 'Kapitola v rozsahu',
  'kapitola-hotova': 'Hotové kapitoly',
  ukol: 'Úkoly',
  milnik: 'Milníky',
  ai: 'Záznamy AI',
  vyzva: 'Výzvy',
  odznak: 'Odznaky',
};

/** Denní XP z dokumentu podle změn od začátku dne */
export function docDayXp(revised: number, wordsDelta: number): { revize: number; slova: number } {
  return {
    revize: Math.min(DOC_XP.dailyCap, Math.max(0, revised) * DOC_XP.perRevision),
    slova: Math.min(DOC_XP.dailyCap, Math.floor(Math.max(0, wordsDelta) / 100) * DOC_XP.per100Words),
  };
}

/** Nastaví XP pro odkaz na max(dosavadní, nové) – během dne nikdy nesníží. */
async function upsertMax(d: YggdrasilDB, ref: string, source: string, amount: number, at: number): Promise<void> {
  const existing = await d.xp.where('ref').equals(ref).first();
  if (existing) {
    if (amount > existing.amount) await d.xp.update(existing.id!, { amount, at });
  } else if (amount > 0) {
    await d.xp.add({ ref, source, amount, at });
  }
}

/** Po načtení nové verze dokumentu nebo po kalibraci: dopočítá XP z dokumentu a kapitol. */
export async function syncDocXp(d: YggdrasilDB = defaultDb, now = new Date()): Promise<void> {
  const cal = ((await d.kv.get('calibration'))?.value as Calibration | undefined) ?? { charsPerPage: DEFAULT_CHARS_PER_PAGE };
  const dayStart = startOfDay(now);
  const recent = await d.snapshots.where('takenAt').aboveOrEqual(dayStart).toArray();
  const before = await d.snapshots.where('takenAt').below(dayStart).last();
  const snaps = before ? [before, ...recent] : recent;
  const latest = await d.snapshots.orderBy('takenAt').last();
  const targets = await d.chapters.toArray();
  const at = now.getTime();

  await d.transaction('rw', d.xp, async () => {
    if (snaps.length) {
      const p = progressSince(snaps, dayStart, cal);
      const x = docDayXp(p.revised, p.wordsDelta);
      const day = dayKey(now);
      await upsertMax(d, `doc:${day}:revize`, 'revize', x.revize, at);
      await upsertMax(d, `doc:${day}:slova`, 'slova', x.slova, at);
    }
    // Kapitola poprvé v rozsahu: odměna jednou, při pozdějším krácení se nebere zpět
    for (const r of groveRows(latest, targets, cal)) {
      if (r.min > 0 && r.pages >= r.min) await upsertMax(d, `kapitola-min:${r.key}`, 'kapitola-rozsah', CHAPTER_XP.minReached, at);
    }
  });
}

/** Označí kapitolu jako hotovou (+300 XP) nebo to vrátí (XP se odebere). */
export async function setChapterDone(key: string, done: boolean, d: YggdrasilDB = defaultDb): Promise<void> {
  await d.transaction('rw', d.chapters, d.xp, async () => {
    await d.chapters.update(key, { done });
    const ref = `kapitola-hotova:${key}`;
    await d.xp.where('ref').equals(ref).delete();
    if (done) await d.xp.add({ ref, source: 'kapitola-hotova', amount: CHAPTER_XP.done, at: Date.now() });
  });
}

export const xpEvents = liveQuery(() => defaultDb.xp.toArray());

export function xpTotal(events: XpEvent[]): number {
  return events.reduce((a, e) => a + e.amount, 0);
}

export function xpSince(events: XpEvent[], from: number): number {
  return events.filter((e) => e.at >= from).reduce((a, e) => a + e.amount, 0);
}

/** XP podle zdroje, od největšího */
export function xpBySource(events: XpEvent[]): { source: string; label: string; amount: number }[] {
  const m = new Map<string, number>();
  for (const e of events) m.set(e.source, (m.get(e.source) ?? 0) + e.amount);
  return [...m]
    .map(([source, amount]) => ({ source, label: SOURCE_LABEL[source] ?? source, amount }))
    .filter((x) => x.amount > 0)
    .sort((a, b) => b.amount - a.amount);
}
