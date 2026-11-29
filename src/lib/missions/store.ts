/**
 * Mise v databázi. XP za splnění má odkaz `mission:<id>`:
 * zrušení splnění nebo smazání mise XP zase odebere.
 */
import { liveQuery } from 'dexie';
import { db as defaultDb, type YggdrasilDB } from '../db';
import type { Mission } from '../types';
import { DEFAULT_MILESTONES, missionXp } from './logic';

const SEEDED_KEY = 'missionsSeeded';

export const allMissions = liveQuery(() => defaultDb.missions.toArray());

/** Při prvním spuštění vloží milníky z harmonogramu (jen jednou, i když je pak smažeš). */
export async function ensureDefaultMissions(d: YggdrasilDB = defaultDb, now = Date.now()): Promise<void> {
  await d.transaction('rw', d.missions, d.kv, async () => {
    if (await d.kv.get(SEEDED_KEY)) return;
    await d.missions.bulkAdd(DEFAULT_MILESTONES.map((m, i) => ({ ...m, done: false, createdAt: now + i })));
    await d.kv.put({ key: SEEDED_KEY, value: now });
  });
}

export type MissionInput = Pick<Mission, 'title' | 'size'> & Partial<Pick<Mission, 'due' | 'chapterKey' | 'note'>>;

function clean(m: MissionInput): MissionInput {
  const title = m.title.trim().slice(0, 200);
  if (!title) throw new Error('Mise potřebuje název.');
  if (m.due && !/^\d{4}-\d{2}-\d{2}$/.test(m.due)) throw new Error('Termín nemá správný tvar.');
  return { ...m, title, due: m.due || undefined, chapterKey: m.chapterKey || undefined, note: m.note?.trim() || undefined };
}

export async function addMission(m: MissionInput, d: YggdrasilDB = defaultDb): Promise<number> {
  return (await d.missions.add({ ...clean(m), done: false, createdAt: Date.now() })) as number;
}

/** Úprava názvu, termínu, velikosti, kapitoly. U splněné mise se XP přepočítá. */
export async function updateMission(id: number, m: MissionInput, d: YggdrasilDB = defaultDb): Promise<void> {
  const patch = clean(m);
  await d.transaction('rw', d.missions, d.xp, async () => {
    const cur = await d.missions.get(id);
    if (!cur) return;
    // tag zůstává (odevzdání / Meta Ads), milník zůstává milníkem
    const next: Mission = { ...cur, ...patch, size: cur.size === 'milnik' ? 'milnik' : patch.size === 'milnik' ? cur.size : patch.size };
    await d.missions.put(next);
    if (next.done) await award(d, next);
  });
}

async function award(d: YggdrasilDB, m: Mission): Promise<void> {
  const ref = `mission:${m.id}`;
  await d.xp.where('ref').equals(ref).delete();
  if (m.done) {
    await d.xp.add({ at: m.doneAt ?? Date.now(), amount: missionXp(m), source: m.size === 'milnik' ? 'milnik' : 'ukol', ref });
  }
}

/** Splnit / vrátit. Vrátí XP, které mise dala (0 při vrácení). */
export async function setDone(id: number, done: boolean, d: YggdrasilDB = defaultDb, now = Date.now()): Promise<number> {
  return d.transaction('rw', d.missions, d.xp, async () => {
    const cur = await d.missions.get(id);
    if (!cur) return 0;
    const next: Mission = { ...cur, done, doneAt: done ? (cur.done ? cur.doneAt : now) : undefined };
    await d.missions.put(next);
    await award(d, next);
    return done ? missionXp(next) : 0;
  });
}

export async function deleteMission(id: number, d: YggdrasilDB = defaultDb): Promise<void> {
  await d.transaction('rw', d.missions, d.xp, async () => {
    await d.xp.where('ref').equals(`mission:${id}`).delete();
    await d.missions.delete(id);
  });
}

/** Odevzdáno = splněný milník „odevzdání“ (odemkne úroveň Yggdrasil) */
export function isSubmitted(missions: Mission[]): boolean {
  return missions.some((m) => m.tag === 'odevzdani' && m.done);
}
