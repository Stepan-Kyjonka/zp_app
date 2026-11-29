/**
 * Záznamy AI v lokální databázi. Každý záznam = +5 XP (odměna za poctivost,
 * úroveň 3 nic neubírá), XP má odkaz `ai:<id>`, takže jde se záznamem smazat.
 * „Žádné AI“ se neukládá jako záznam, jen se u sezení poznamená, že je zodpovězené.
 */
import { liveQuery } from 'dexie';
import { db as defaultDb, type YggdrasilDB } from '../db';
import type { AiIntensity, AiLog, AiTag, AiTool } from '../types';
import { levelFor } from './estimate';

export const AI_XP = 5;
const ASKED = (sessionId: number) => `ai-asked:${sessionId}`;
const LAST_TAGS = 'ai-last';

export interface AiEntry {
  tool: AiTool;
  intensity: AiIntensity;
  tags: AiTag[];
  sessionId?: number;
  at?: number;
  tokensIn?: number;
  tokensCached?: number;
  tokensOut?: number;
}

const TAGS: AiTag[] = ['napady', 'zdroje', 'korektura', 'text'];

function cleanTokens(n: number | undefined): number | undefined {
  if (n === undefined || n === null || Number.isNaN(n)) return undefined;
  const v = Math.round(n);
  if (v < 0 || v > 50_000_000) throw new Error('Počet tokenů musí být 0 až 50 milionů.');
  return v;
}

export async function addAiLog(e: AiEntry, d: YggdrasilDB = defaultDb): Promise<number> {
  const tags = TAGS.filter((t) => e.tags.includes(t));
  const at = e.at ?? Date.now();
  const log: AiLog = {
    at,
    sessionId: e.sessionId,
    tool: e.tool,
    intensity: e.intensity,
    tags,
    level: levelFor(tags),
    tokensIn: cleanTokens(e.tokensIn),
    tokensCached: cleanTokens(e.tokensCached),
    tokensOut: cleanTokens(e.tokensOut),
  };
  return d.transaction('rw', d.aiLogs, d.xp, d.kv, async () => {
    const id = (await d.aiLogs.add(log)) as number;
    await d.xp.add({ at, amount: AI_XP, source: 'ai', ref: `ai:${id}` });
    if (e.sessionId !== undefined) await d.kv.put({ key: ASKED(e.sessionId), value: 'ai' });
    await d.kv.put({ key: LAST_TAGS, value: { tool: e.tool, tags } });
    return id;
  });
}

export async function deleteAiLog(id: number, d: YggdrasilDB = defaultDb): Promise<void> {
  await d.transaction('rw', d.aiLogs, d.xp, async () => {
    await d.xp.where('ref').equals(`ai:${id}`).delete();
    await d.aiLogs.delete(id);
  });
}

/** „Bez AI“ u sezení – nic se nepřipíše ani neubere, jen se karta už neukáže. */
export async function markNoAi(sessionId: number, d: YggdrasilDB = defaultDb): Promise<void> {
  await d.kv.put({ key: ASKED(sessionId), value: 'zadne' });
}

/** Odpověď u sezení: 'ai', 'zadne', nebo undefined (zatím nezodpovězeno) */
export async function askedFor(sessionId: number, d: YggdrasilDB = defaultDb): Promise<'ai' | 'zadne' | undefined> {
  return (await d.kv.get(ASKED(sessionId)))?.value as 'ai' | 'zadne' | undefined;
}

export async function lastChoice(d: YggdrasilDB = defaultDb): Promise<{ tool: AiTool; tags: AiTag[] } | undefined> {
  return (await d.kv.get(LAST_TAGS))?.value as { tool: AiTool; tags: AiTag[] } | undefined;
}

export const aiLogs = liveQuery(() => defaultDb.aiLogs.orderBy('at').reverse().toArray());
