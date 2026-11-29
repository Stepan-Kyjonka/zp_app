import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { YggdrasilDB } from '../db';
import type { Mission } from '../types';
import { dueText, daysLeft, milestoneShare, missionXp, onTime, rhythm, sortOpen } from './logic';
import { addMission, deleteMission, ensureDefaultMissions, isSubmitted, setDone, updateMission } from './store';

const at = (y: number, m: number, d: number, h = 12) => new Date(y, m - 1, d, h).getTime();
const ms = (p: Partial<Mission>): Mission => ({ title: 'x', size: 'maly', done: false, createdAt: 0, ...p });

describe('logika misí', () => {
  it('dní do termínu a text', () => {
    const now = new Date(2026, 10, 29, 22);
    expect(daysLeft(ms({ due: '2026-11-30' }), now)).toBe(1);
    expect(dueText(1)).toBe('zítra');
    expect(dueText(0)).toBe('dnes');
    expect(dueText(3)).toBe('za 3 dny');
    expect(dueText(12)).toBe('za 12 dní');
    expect(dueText(-2)).toBe('2 dny po termínu');
    expect(dueText(undefined)).toBe('bez termínu');
  });

  it('milník včas 250, po termínu 100; splnění v den termínu je včas', () => {
    const m = ms({ size: 'milnik', due: '2026-11-30' });
    expect(missionXp(m, at(2026, 11, 30, 23))).toBe(250);
    expect(missionXp(m, at(2026, 12, 1, 0))).toBe(100);
    expect(onTime({ ...m, doneAt: at(2026, 11, 30, 23) })).toBe(true);
    expect(missionXp(ms({ size: 'velky' }))).toBe(100);
  });

  it('rytmus: skluz, předstih, v plánu', () => {
    const now = new Date(2026, 11, 10);
    expect(rhythm([ms({ size: 'milnik', due: '2026-12-07' })], now)).toMatchObject({ state: 'skluz', days: 3 });
    expect(rhythm([ms({ size: 'milnik', due: '2026-12-20', done: true, doneAt: at(2026, 12, 15) })], now)).toMatchObject({ state: 'predstih', days: 5 });
    expect(rhythm([ms({ size: 'milnik', due: '2026-12-20' })], now).state).toBe('v-planu');
    // úkoly po termínu rytmus nekazí
    expect(rhythm([ms({ due: '2026-12-01' })], now).state).toBe('v-planu');
  });

  it('řazení: podle termínu, bez termínu na konec', () => {
    const list = [ms({ title: 'c', createdAt: 1 }), ms({ title: 'b', due: '2027-01-10' }), ms({ title: 'a', due: '2026-12-01' })];
    expect(sortOpen(list).map((m) => m.title)).toEqual(['a', 'b', 'c']);
  });

  it('podíl milníků', () => {
    expect(milestoneShare([ms({ size: 'milnik', done: true }), ms({ size: 'milnik' }), ms({})])).toBe(0.5);
    expect(milestoneShare([])).toBe(0);
  });
});

let d: YggdrasilDB;
let n = 0;
beforeEach(() => {
  d = new YggdrasilDB(`mis-${n++}`);
});
const xpSum = async () => (await d.xp.toArray()).reduce((a, e) => a + e.amount, 0);

describe('mise v databázi', () => {
  it('harmonogram se vloží jen jednou, i po smazání', async () => {
    await ensureDefaultMissions(d);
    expect(await d.missions.count()).toBe(5);
    const first = (await d.missions.toArray())[0];
    await deleteMission(first.id!, d);
    await ensureDefaultMissions(d);
    expect(await d.missions.count()).toBe(4);
  });

  it('splnit a vrátit: XP přijde a odejde, dvojí splnění nepřičte dvakrát', async () => {
    const id = await addMission({ title: 'APA 7', size: 'stredni' }, d);
    expect(await setDone(id, true, d)).toBe(50);
    await setDone(id, true, d);
    expect(await xpSum()).toBe(50);
    await setDone(id, false, d);
    expect(await xpSum()).toBe(0);
  });

  it('posunutí termínu splněného milníku přepočítá XP', async () => {
    const id = await addMission({ title: 'Zdroje', size: 'milnik', due: '2026-11-30' }, d);
    await setDone(id, true, d, at(2026, 12, 2));
    expect(await xpSum()).toBe(100);
    await updateMission(id, { title: 'Zdroje', size: 'milnik', due: '2026-12-05' }, d);
    expect(await xpSum()).toBe(250);
    expect((await d.missions.get(id))!.size).toBe('milnik');
  });

  it('prázdný název a špatný termín odmítne', async () => {
    await expect(addMission({ title: '  ', size: 'maly' }, d)).rejects.toThrow();
    await expect(addMission({ title: 'x', size: 'maly', due: '30.11.' }, d)).rejects.toThrow();
  });

  it('smazání splněné mise odebere XP; odevzdání odemkne Yggdrasil', async () => {
    await ensureDefaultMissions(d);
    const odevzdani = (await d.missions.toArray()).find((m) => m.tag === 'odevzdani')!;
    expect(isSubmitted(await d.missions.toArray())).toBe(false);
    await setDone(odevzdani.id!, true, d, at(2027, 3, 20));
    expect(isSubmitted(await d.missions.toArray())).toBe(true);
    expect(await xpSum()).toBe(250);
    await deleteMission(odevzdani.id!, d);
    expect(await xpSum()).toBe(0);
  });
});
