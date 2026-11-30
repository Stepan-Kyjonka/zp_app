import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { YggdrasilDB } from '../db';
import { byId, CHALLENGES, emptyState, newlyMet, offerFor, PICK_MAX, progressOf, rerollOffer, togglePick, type PeriodMetrics } from './logic';
import { loadState, periodMetrics, periodOf, pick, reroll, setManualDone, syncChallenges } from './store';

const M = (p: Partial<PeriodMetrics> = {}): PeriodMetrics => ({
  minutes: 0,
  writingMinutes: 0,
  researchMinutes: 0,
  blocks: 0,
  missionsDone: 0,
  ...p,
});

describe('logika výzev', () => {
  it('nabídka: 3 výzvy daného rozsahu, deterministicky, s měřitelnou i ruční', () => {
    for (const scope of ['den', 'tyden'] as const) {
      for (let i = 1; i <= 28; i++) {
        const per = `${scope}:2026-12-${String(i).padStart(2, '0')}`;
        const o = offerFor(scope, per);
        expect(o).toHaveLength(3);
        expect(new Set(o).size).toBe(3);
        expect(o.every((id) => byId.get(id)!.scope === scope)).toBe(true);
        expect(o.some((id) => byId.get(id)!.measure)).toBe(true);
        expect(o.some((id) => !byId.get(id)!.measure)).toBe(true);
        expect(offerFor(scope, per)).toEqual(o);
      }
    }
  });

  it('výměna nabídky jen bez výběru', () => {
    const s = emptyState('den', 'd:2026-12-01');
    const r = rerollOffer(s, 'den', 'd:2026-12-01');
    expect(r.reroll).toBe(1);
    const picked = togglePick(r, r.offered[0]);
    expect(rerollOffer(picked, 'den', 'd:2026-12-01')).toBe(picked);
  });

  it('výběr nejvýš 2, splněnou nejde zrušit', () => {
    let s = emptyState('den', 'd:2026-12-02');
    for (const id of s.offered) s = togglePick(s, id);
    expect(s.picked).toHaveLength(PICK_MAX);
    s = { ...s, done: { [s.picked[0]]: 1 } };
    expect(togglePick(s, s.picked[0]).picked).toHaveLength(2);
    expect(togglePick(s, s.picked[1]).picked).toHaveLength(1);
    // mimo nabídku nic
    expect(togglePick(s, 'neexistuje')).toBe(s);
  });

  it('měření: hodiny, kapitola, bez dokumentu nula', () => {
    expect(progressOf(byId.get('hodiny-8')!, M({ minutes: 485 }))).toMatchObject({ value: 8, met: true });
    expect(progressOf(byId.get('hodiny-8')!, M({ minutes: 470 }))?.met).toBe(false);
    expect(progressOf(byId.get('kapitola-2')!, M({ bestChapterPages: 2.04 }))?.met).toBe(true);
    expect(progressOf(byId.get('revize-5')!, M())?.value).toBe(0);
    expect(progressOf(byId.get('smysl')!, M())).toBeUndefined();
  });

  it('newlyMet jen u vybraných a nesplněných', () => {
    const s = { offered: ['psani-25', 'dva-bloky', 'smysl'], picked: ['psani-25', 'smysl'], done: {}, reroll: 0 };
    expect(newlyMet(s, M({ writingMinutes: 30, blocks: 5 }))).toEqual(['psani-25']);
    expect(newlyMet({ ...s, done: { 'psani-25': 1 } }, M({ writingMinutes: 30 }))).toEqual([]);
  });

  it('každá výzva má název a nápovědu', () => {
    for (const c of CHALLENGES) expect(c.title.length && c.hint.length).toBeTruthy();
  });
});

describe('výzvy v databázi', () => {
  let d: YggdrasilDB;
  const now = new Date(2026, 11, 2, 15); // středa 2. 12. 2026
  beforeEach(async () => {
    d = new YggdrasilDB(`t-ch-${Math.random()}`);
    await d.open();
  });

  it('období: den a týden od pondělí', () => {
    expect(periodOf('den', now).key).toBe('d:2026-12-02');
    expect(periodOf('tyden', now).key).toBe('w:2026-11-30');
  });

  it('měřitelná výzva se splní sama a dá XP jednou', async () => {
    const p = periodOf('den', now);
    const s = await loadState(p, d);
    // vyber psaní, pokud ho nabídka nemá, vynuť ho
    await d.kv.put({ key: `vyzvy:${p.key}`, value: { ...s, offered: ['psani-25', 'smysl', 'apa-5'] } });
    await pick(p, 'psani-25', d);
    expect(await syncChallenges(d, now)).toEqual([]);
    await d.sessions.add({
      startedAt: new Date(2026, 11, 2, 9).getTime(),
      endedAt: new Date(2026, 11, 2, 9, 30).getTime(),
      kind: 'psani',
      kindMinutes: { psani: 30 },
      focusMinutes: 30,
      blocks: 0,
      blockLength: 50,
    });
    expect(await syncChallenges(d, now)).toEqual([{ scope: 'den', id: 'psani-25' }]);
    expect(await syncChallenges(d, now)).toEqual([]);
    const xp = await d.xp.where('ref').equals('vyzva:d:2026-12-02:psani-25').toArray();
    expect(xp.map((x) => x.amount)).toEqual([30]);
  });

  it('ruční výzva: splnit a vrátit (XP se odebere), nevybranou ne', async () => {
    const p = periodOf('tyden', now);
    const s = await loadState(p, d);
    await d.kv.put({ key: `vyzvy:${p.key}`, value: { ...s, offered: ['korektor', 'hodiny-8', 'ukol'] } });
    expect(await setManualDone(p, 'korektor', true, d)).toBe(0);
    await pick(p, 'korektor', d);
    expect(await setManualDone(p, 'korektor', true, d)).toBe(100);
    expect(await d.xp.where('source').equals('vyzva').count()).toBe(1);
    await setManualDone(p, 'korektor', false, d);
    expect(await d.xp.where('source').equals('vyzva').count()).toBe(0);
    expect((await loadState(p, d)).done).toEqual({});
  });

  it('výměna nabídky se uloží', async () => {
    const p = periodOf('den', now);
    const before = (await loadState(p, d)).offered;
    await reroll(p, d);
    const after = await loadState(p, d);
    expect(after.reroll).toBe(1);
    expect(after.offered).toEqual(offerFor('den', p.key, 1));
    expect(before).toEqual(offerFor('den', p.key, 0));
  });

  it('metriky: mise a čas jen v období', async () => {
    const p = periodOf('tyden', now);
    await d.missions.bulkAdd([
      { title: 'a', size: 'maly', done: true, doneAt: new Date(2026, 11, 1).getTime(), createdAt: 0 },
      { title: 'b', size: 'maly', done: true, doneAt: new Date(2026, 10, 20).getTime(), createdAt: 0 },
    ]);
    await d.sessions.add({ startedAt: new Date(2026, 10, 28).getTime(), endedAt: new Date(2026, 10, 28, 2).getTime(), kind: 'reserse', kindMinutes: {}, focusMinutes: 120, blocks: 2, blockLength: 50 });
    await d.sessions.add({ startedAt: new Date(2026, 11, 1).getTime(), endedAt: new Date(2026, 11, 1, 2).getTime(), kind: 'reserse', kindMinutes: {}, focusMinutes: 120, blocks: 2, blockLength: 50 });
    const m = await periodMetrics(p, d);
    expect(m).toMatchObject({ missionsDone: 1, minutes: 120, researchMinutes: 120, blocks: 2 });
    expect(m.revised).toBeUndefined();
  });
});
