/**
 * Schránka nápadů: rychlé uložení nápadu (z Gemini, Clauda nebo vlastního)
 * s přiřazením ke kapitole, aby se neztrácely. Nápad jde jedním klepnutím
 * proměnit v úkol. Za nápady se XP nedává (body jsou za práci, ne za sbírání).
 */
import { liveQuery } from 'dexie';
import { db as defaultDb, type YggdrasilDB } from '../db';
import type { Idea, IdeaSource } from '../types';

export const IDEA_MAX = 2000;
/** Název úkolu z nápadu: první věta, nejvýš 120 znaků */
export const TASK_TITLE_MAX = 120;

export const SOURCE_LABEL: Record<IdeaSource, string> = { gemini: 'Gemini', claude: 'Claude', vlastni: 'Vlastní' };

export const allIdeas = liveQuery(() => defaultDb.ideas.orderBy('at').reverse().toArray());

export async function addIdea(text: string, source: IdeaSource, chapterKey?: string, d: YggdrasilDB = defaultDb, now = Date.now()): Promise<number> {
  const t = text.trim();
  if (!t) throw new Error('Nápad je prázdný.');
  if (t.length > IDEA_MAX) throw new Error(`Nápad je delší než ${IDEA_MAX} znaků. Ulož jen jádro, celé znění nech v konverzaci.`);
  return (await d.ideas.add({ at: now, text: t, source, chapterKey: chapterKey || undefined })) as number;
}

export async function updateIdea(id: number, patch: Partial<Pick<Idea, 'text' | 'chapterKey' | 'source'>>, d: YggdrasilDB = defaultDb): Promise<void> {
  const p = { ...patch };
  if (p.text !== undefined) {
    p.text = p.text.trim();
    if (!p.text) throw new Error('Nápad je prázdný.');
    if (p.text.length > IDEA_MAX) throw new Error(`Nápad je delší než ${IDEA_MAX} znaků.`);
  }
  if ('chapterKey' in p) p.chapterKey = p.chapterKey || undefined;
  await d.ideas.update(id, p);
}

export async function setIdeaDone(id: number, done: boolean, d: YggdrasilDB = defaultDb, now = Date.now()): Promise<void> {
  await d.ideas.update(id, { done, doneAt: done ? now : undefined });
}

export async function deleteIdea(id: number, d: YggdrasilDB = defaultDb): Promise<void> {
  await d.ideas.delete(id);
}

/** Krátký název úkolu z textu nápadu */
export function taskTitle(text: string): string {
  const first = text.trim().split(/(?<=[.!?])\s|\n/)[0].trim();
  if (first.length <= TASK_TITLE_MAX) return first;
  const cut = first.slice(0, TASK_TITLE_MAX - 1);
  const sp = cut.lastIndexOf(' ');
  return `${(sp > 60 ? cut.slice(0, sp) : cut).trimEnd()}…`;
}

/** Z nápadu udělá malý úkol ve stejné kapitole; nápad se označí jako zpracovaný. */
export async function ideaToMission(id: number, d: YggdrasilDB = defaultDb, now = Date.now()): Promise<number | undefined> {
  return d.transaction('rw', d.ideas, d.missions, async () => {
    const idea = await d.ideas.get(id);
    if (!idea || idea.missionId) return idea?.missionId;
    const missionId = (await d.missions.add({
      title: taskTitle(idea.text),
      size: 'maly',
      chapterKey: idea.chapterKey,
      note: idea.text.length > TASK_TITLE_MAX ? 'z nápadu ve schránce' : undefined,
      done: false,
      createdAt: now,
    })) as number;
    await d.ideas.update(id, { missionId, done: true, doneAt: now });
    return missionId;
  });
}
