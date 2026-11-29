import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { YggdrasilDB } from '../db';
import { addManual, closeCurrentSession, deleteSession, recordBlock, todaySummary } from './store';
import type { BlockResult } from './timer';

const MIN = 60_000;
const day = (h: number, m = 0) => new Date(2026, 11, 5, h, m).getTime();

function block(start: number, minutes = 50, completed = true, kind: 'psani' | 'reserse' = 'psani'): BlockResult {
  return {
    blockId: start,
    startedAt: start,
    endedAt: start + minutes * MIN,
    minutes,
    completed,
    blockLength: 50,
    bonusXp: completed ? 10 : 0,
    kindMinutes: { [kind]: minutes },
  };
}

let d: YggdrasilDB;
let n = 0;
beforeEach(() => {
  d = new YggdrasilDB(`test-${n++}`);
});

const xpSum = async () => (await d.xp.toArray()).reduce((a, e) => a + e.amount, 0);

describe('zápis sezení', () => {
  it('bloky po sobě tvoří jedno sezení, XP = minuty + bonus', async () => {
    const a = await recordBlock(block(day(9)), d);
    const b = await recordBlock(block(day(10), 50, true, 'reserse'), d);
    expect(a).toBe(b);
    const s = (await d.sessions.get(a!))!;
    expect(s).toMatchObject({ focusMinutes: 100, blocks: 2, kindMinutes: { psani: 50, reserse: 50 }, endedAt: day(10, 50) });
    expect(await xpSum()).toBe(120);
  });

  it('stejný blok se nezapíše dvakrát (dvě okna)', async () => {
    await recordBlock(block(day(9)), d);
    expect(await recordBlock(block(day(9)), d)).toBeNull();
    expect(await d.sessions.count()).toBe(1);
    expect(await xpSum()).toBe(60);
  });

  it('po dlouhé přestávce nebo „Ukončit sezení“ začne nové', async () => {
    await recordBlock(block(day(8)), d);
    await recordBlock(block(day(13)), d); // 4 h mezera
    expect(await d.sessions.count()).toBe(2);
    await closeCurrentSession(d);
    await recordBlock(block(day(14)), d);
    expect(await d.sessions.count()).toBe(3);
  });

  it('předčasně ukončený blok: bez bonusu a nepočítá se jako celý', async () => {
    const id = await recordBlock(block(day(9), 20, false), d);
    expect((await d.sessions.get(id!))!.blocks).toBe(0);
    expect(await xpSum()).toBe(20);
  });

  it('ruční doplnění a smazání i s XP', async () => {
    const id = await addManual({ kind: 'reserse', minutes: 45, endedAt: day(16) }, d);
    expect(await xpSum()).toBe(45);
    await expect(addManual({ kind: 'psani', minutes: 0, endedAt: day(16) }, d)).rejects.toThrow();
    await deleteSession(id, d);
    expect(await d.sessions.count()).toBe(0);
    expect(await xpSum()).toBe(0);
  });

  it('dnešní souhrn', async () => {
    await recordBlock(block(day(9)), d);
    await addManual({ kind: 'data', minutes: 30, endedAt: day(18) }, d);
    const all = await d.sessions.toArray();
    expect(todaySummary(all, new Date(day(20)))).toEqual({ minutes: 80, blocks: 1, sessions: 2 });
    expect(todaySummary(all, new Date(day(20) + 86_400_000)).minutes).toBe(0);
  });
});
