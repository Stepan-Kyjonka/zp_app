/**
 * Zápis sezení a XP do lokální databáze.
 * Každé XP má odkaz `session:<id>`, takže jde po smazání sezení odebrat
 * i přepočítat. Blok se zapíše jen jednou, i když je appka otevřená ve dvou oknech.
 */
import { liveQuery } from 'dexie';
import { db as defaultDb, type YggdrasilDB } from '../db';
import { startOfDay } from '../diff';
import type { Session, WorkKind } from '../types';
import { addKindMinutes, continuesSession, dominantKind, type BlockResult } from './timer';

const CLOSED_KEY = 'closedSession';

/** Zapíše blok: připojí ho k běžícímu sezení, nebo založí nové. Vrátí id sezení (null = už zapsáno). */
export async function recordBlock(b: BlockResult, d: YggdrasilDB = defaultDb): Promise<number | null> {
  return d.transaction('rw', d.sessions, d.xp, d.kv, async () => {
    const key = `block:${b.blockId}`;
    if (await d.kv.get(key)) return null;

    const last = await d.sessions.orderBy('startedAt').last();
    const closed = (await d.kv.get(CLOSED_KEY))?.value;
    let id: number;
    if (last?.id !== undefined && !last.manual && closed !== last.id && continuesSession(last.endedAt, b.startedAt)) {
      const km = addKindMinutes(last.kindMinutes ?? {}, b.kindMinutes);
      id = last.id;
      await d.sessions.update(id, {
        endedAt: Math.max(last.endedAt ?? 0, b.endedAt),
        kindMinutes: km,
        kind: dominantKind(km, last.kind),
        focusMinutes: last.focusMinutes + b.minutes,
        blocks: last.blocks + (b.completed ? 1 : 0),
        blockLength: b.blockLength,
        chapterKey: b.chapterKey ?? last.chapterKey,
      });
    } else {
      id = (await d.sessions.add({
        startedAt: b.startedAt,
        endedAt: b.endedAt,
        kind: dominantKind(b.kindMinutes, 'psani'),
        kindMinutes: b.kindMinutes,
        chapterKey: b.chapterKey,
        focusMinutes: b.minutes,
        blocks: b.completed ? 1 : 0,
        blockLength: b.blockLength,
      })) as number;
    }

    await d.kv.put({ key, value: id });
    const ref = `session:${id}`;
    await d.xp.add({ at: b.endedAt, amount: b.minutes, source: 'cas', ref });
    if (b.completed && b.bonusXp) await d.xp.add({ at: b.endedAt, amount: b.bonusXp, source: 'blok', ref });
    return id;
  });
}

/** „Ukončit sezení“: další blok založí nové sezení, i když navazuje hned. */
export async function closeCurrentSession(d: YggdrasilDB = defaultDb): Promise<void> {
  const last = await d.sessions.orderBy('startedAt').last();
  if (last?.id !== undefined) await d.kv.put({ key: CLOSED_KEY, value: last.id });
}

export interface ManualEntry {
  kind: WorkKind;
  minutes: number;
  /** Konec práce (ms) */
  endedAt: number;
  chapterKey?: string;
}

/** Ručně doplněný čas (zapomenutý časovač): XP za minuty, bez bonusu za blok. */
export async function addManual(e: ManualEntry, d: YggdrasilDB = defaultDb): Promise<number> {
  const minutes = Math.round(e.minutes);
  if (!(minutes >= 1 && minutes <= 16 * 60)) throw new Error('Zadej 1 až 960 minut.');
  return d.transaction('rw', d.sessions, d.xp, async () => {
    const id = (await d.sessions.add({
      startedAt: e.endedAt - minutes * 60_000,
      endedAt: e.endedAt,
      kind: e.kind,
      kindMinutes: { [e.kind]: minutes },
      chapterKey: e.chapterKey,
      focusMinutes: minutes,
      blocks: 0,
      blockLength: 0,
      manual: true,
    })) as number;
    await d.xp.add({ at: e.endedAt, amount: minutes, source: 'cas-rucne', ref: `session:${id}` });
    return id;
  });
}

/** Smaže sezení i XP, které z něj vzniklo. */
export async function deleteSession(id: number, d: YggdrasilDB = defaultDb): Promise<void> {
  await d.transaction('rw', d.sessions, d.xp, async () => {
    await d.xp.where('ref').equals(`session:${id}`).delete();
    await d.sessions.delete(id);
  });
}

export const recentSessions = liveQuery(() => defaultDb.sessions.orderBy('startedAt').reverse().limit(30).toArray());

/** Dnešní souhrn: minuty, dokončené bloky (sezení, která dnes skončila) */
export function todaySummary(sessions: Session[], now: Date): { minutes: number; blocks: number; sessions: number } {
  const from = startOfDay(now);
  const today = sessions.filter((s) => (s.endedAt ?? s.startedAt) >= from);
  return {
    minutes: today.reduce((a, s) => a + s.focusMinutes, 0),
    blocks: today.reduce((a, s) => a + s.blocks, 0),
    sessions: today.length,
  };
}
