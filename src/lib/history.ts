/**
 * Import historie: práce z doby před Yggdrasilem (sezení a záznamy AI).
 *
 * Na rozdíl od obnovy zálohy nic nemaže, jen přidává. Každý soubor má id,
 * takže ho nejde naimportovat dvakrát, a import jde celý vrátit
 * (appka si pamatuje, která sezení, záznamy AI a XP přidal).
 */
import { liveQuery } from 'dexie';
import { db as defaultDb, type YggdrasilDB } from './db';
import { AI_XP } from './ai/store';
import { levelFor } from './ai/estimate';
import { WORK_KINDS, type AiLog, type AiTag, type AiTool, type Session, type WorkKind } from './types';

export const HISTORY_KIND = 'historie';
export const HISTORY_FORMAT = 1;
const MAX_BYTES = 5 * 1024 * 1024;
const KEY = (id: string) => `history:${id}`;

export interface HistoryAi {
  at: number;
  tool: AiTool;
  intensity: 'trochu' | 'hodne';
  tags: AiTag[];
  tokensIn?: number;
  tokensCached?: number;
  tokensOut?: number;
}

export interface HistorySession {
  startedAt: number;
  endedAt: number;
  kind: WorkKind;
  kindMinutes: Partial<Record<WorkKind, number>>;
  focusMinutes: number;
  chapterKey?: string;
  ai?: HistoryAi[];
}

export interface HistoryFile {
  app: 'yggdrasil';
  kind: typeof HISTORY_KIND;
  format: number;
  id: string;
  createdAt: string;
  note?: string;
  sessions: HistorySession[];
}

/** Co import přidal (kvůli vrácení) */
export interface HistoryRecord {
  id: string;
  note?: string;
  importedAt: number;
  sessionIds: number[];
  aiIds: number[];
  minutes: number;
}

const KINDS = new Set<string>(WORK_KINDS.map((k) => k.id));
const TOOLS = new Set<string>(['claude', 'gemini', 'elicit', 'scispace', 'consensus', 'jine']);
const TAGS = new Set<string>(['napady', 'zdroje', 'korektura', 'text']);
const DAY_MIN = 24 * 60;

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const tok = (v: unknown) => v === undefined || (isNum(v) && v >= 0 && v <= 50_000_000);

function checkSession(s: unknown): s is HistorySession {
  if (!s || typeof s !== 'object') return false;
  const x = s as Record<string, unknown>;
  if (!isNum(x.startedAt) || !isNum(x.endedAt) || x.endedAt < x.startedAt) return false;
  if (!KINDS.has(x.kind as string) || !isNum(x.focusMinutes) || x.focusMinutes < 1 || x.focusMinutes > DAY_MIN) return false;
  if (!x.kindMinutes || typeof x.kindMinutes !== 'object') return false;
  for (const [k, v] of Object.entries(x.kindMinutes)) if (!KINDS.has(k) || !isNum(v) || v < 0) return false;
  if (x.chapterKey !== undefined && typeof x.chapterKey !== 'string') return false;
  if (x.ai !== undefined) {
    if (!Array.isArray(x.ai)) return false;
    for (const a of x.ai as Record<string, unknown>[]) {
      if (!a || !isNum(a.at) || !TOOLS.has(a.tool as string) || !['trochu', 'hodne'].includes(a.intensity as string)) return false;
      if (!Array.isArray(a.tags) || !a.tags.every((t) => TAGS.has(t as string))) return false;
      if (!tok(a.tokensIn) || !tok(a.tokensCached) || !tok(a.tokensOut)) return false;
    }
  }
  return true;
}

/** Zkontroluje soubor historie. Vyhodí srozumitelnou chybu, když něco nesedí. */
export function parseHistory(text: string): HistoryFile {
  if (text.length > MAX_BYTES) throw new Error('Soubor je na historii příliš velký.');
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error('Soubor není platný JSON.');
  }
  const h = raw as Partial<HistoryFile>;
  if (!h || h.app !== 'yggdrasil') throw new Error('Tohle není soubor Yggdrasilu.');
  if (h.kind !== HISTORY_KIND) throw new Error('Tohle není soubor historie. Zálohu obnovíš tlačítkem „Obnovit ze zálohy“.');
  if (h.format !== HISTORY_FORMAT) throw new Error(`Historie má formát ${String(h.format)}, appka umí ${HISTORY_FORMAT}.`);
  if (typeof h.id !== 'string' || !/^[\w.-]{1,80}$/.test(h.id)) throw new Error('Historii chybí platné id.');
  if (!Array.isArray(h.sessions) || !h.sessions.length) throw new Error('Historie neobsahuje žádná sezení.');
  const bad = h.sessions.findIndex((s) => !checkSession(s));
  if (bad >= 0) throw new Error(`Historie je poškozená (sezení ${bad + 1}).`);
  return h as HistoryFile;
}

export function summarizeHistory(h: HistoryFile): { sessions: number; minutes: number; ai: number; from: number; to: number } {
  return {
    sessions: h.sessions.length,
    minutes: h.sessions.reduce((a, s) => a + s.focusMinutes, 0),
    ai: h.sessions.reduce((a, s) => a + (s.ai?.length ?? 0), 0),
    from: Math.min(...h.sessions.map((s) => s.startedAt)),
    to: Math.max(...h.sessions.map((s) => s.endedAt)),
  };
}

/** Přidá sezení (jako ručně doplněná, XP za minuty) a k nim záznamy AI (+5 XP). */
export async function importHistory(h: HistoryFile, d: YggdrasilDB = defaultDb, now = Date.now()): Promise<HistoryRecord> {
  return d.transaction('rw', d.sessions, d.aiLogs, d.xp, d.kv, async () => {
    if (await d.kv.get(KEY(h.id))) throw new Error('Tahle historie už je naimportovaná.');
    const rec: HistoryRecord = { id: h.id, note: h.note, importedAt: now, sessionIds: [], aiIds: [], minutes: 0 };
    for (const s of h.sessions) {
      const minutes = Math.round(s.focusMinutes);
      const session: Session = {
        startedAt: s.startedAt,
        endedAt: s.endedAt,
        kind: s.kind,
        kindMinutes: s.kindMinutes,
        chapterKey: s.chapterKey,
        focusMinutes: minutes,
        blocks: 0,
        blockLength: 0,
        manual: true,
      };
      const id = (await d.sessions.add(session)) as number;
      rec.sessionIds.push(id);
      rec.minutes += minutes;
      await d.xp.add({ at: s.endedAt, amount: minutes, source: 'cas-rucne', ref: `session:${id}` });
      for (const a of s.ai ?? []) {
        const tags = (['napady', 'zdroje', 'korektura', 'text'] as AiTag[]).filter((t) => a.tags.includes(t));
        const log: AiLog = {
          at: a.at,
          sessionId: id,
          tool: a.tool,
          intensity: a.intensity,
          tags,
          level: levelFor(tags),
          tokensIn: a.tokensIn,
          tokensCached: a.tokensCached,
          tokensOut: a.tokensOut,
        };
        const aiId = (await d.aiLogs.add(log)) as number;
        rec.aiIds.push(aiId);
        await d.xp.add({ at: a.at, amount: AI_XP, source: 'ai', ref: `ai:${aiId}` });
      }
      // Na AI se k historickému sezení appka už ptát nemá
      await d.kv.put({ key: `ai-asked:${id}`, value: s.ai?.length ? 'ai' : 'zadne' });
    }
    await d.kv.put({ key: KEY(h.id), value: rec });
    return rec;
  });
}

/** Vrátí import: smaže jeho sezení, záznamy AI i XP z nich. Ostatní data zůstanou. */
export async function removeHistory(id: string, d: YggdrasilDB = defaultDb): Promise<void> {
  await d.transaction('rw', d.sessions, d.aiLogs, d.xp, d.kv, async () => {
    const rec = (await d.kv.get(KEY(id)))?.value as HistoryRecord | undefined;
    if (!rec) return;
    const refs = [...rec.sessionIds.map((s) => `session:${s}`), ...rec.aiIds.map((a) => `ai:${a}`)];
    await d.xp.where('ref').anyOf(refs).delete();
    await d.aiLogs.bulkDelete(rec.aiIds);
    await d.sessions.bulkDelete(rec.sessionIds);
    await d.kv.bulkDelete([KEY(id), ...rec.sessionIds.map((s) => `ai-asked:${s}`)]);
  });
}

export const importedHistories = liveQuery(async () =>
  (await defaultDb.kv.where('key').startsWith('history:').toArray()).map((r) => r.value as HistoryRecord),
);
