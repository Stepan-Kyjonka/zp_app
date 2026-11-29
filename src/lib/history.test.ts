import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { YggdrasilDB } from './db';
import { importHistory, parseHistory, removeHistory, summarizeHistory, type HistoryFile } from './history';

const H = 3_600_000;
const file = (p: Partial<HistoryFile> = {}): HistoryFile => ({
  app: 'yggdrasil',
  kind: 'historie',
  format: 1,
  id: 'historie-test',
  createdAt: '2026-11-29T16:00:00Z',
  sessions: [
    {
      startedAt: 10 * H,
      endedAt: 12 * H,
      kind: 'psani',
      kindMinutes: { psani: 90, reserse: 30 },
      focusMinutes: 120,
      chapterKey: 'k1',
      ai: [{ at: 12 * H, tool: 'claude', intensity: 'hodne', tags: ['zdroje', 'text'], tokensIn: 50_000, tokensCached: 2_000_000, tokensOut: 9_000 }],
    },
    { startedAt: 30 * H, endedAt: 31 * H, kind: 'planovani', kindMinutes: { planovani: 60 }, focusMinutes: 60 },
  ],
  ...p,
});

let d: YggdrasilDB;
beforeEach(async () => {
  d = new YggdrasilDB(`hist-${Math.random()}`);
  await d.open();
});

describe('soubor historie', () => {
  it('přijme platný soubor a shrne ho', () => {
    const h = parseHistory(JSON.stringify(file()));
    expect(summarizeHistory(h)).toEqual({ sessions: 2, minutes: 180, ai: 1, from: 10 * H, to: 31 * H });
  });
  it('odmítne zálohu, cizí soubor a poškozená sezení', () => {
    expect(() => parseHistory('{"app":"yggdrasil","format":1,"tables":{}}')).toThrow(/Obnovit ze zálohy/);
    expect(() => parseHistory('{"app":"jiná"}')).toThrow(/není soubor Yggdrasilu/);
    expect(() => parseHistory('nic')).toThrow(/JSON/);
    const bad = file();
    bad.sessions[1] = { ...bad.sessions[1], kind: 'spanek' as never };
    expect(() => parseHistory(JSON.stringify(bad))).toThrow(/sezení 2/);
    const badAi = file();
    badAi.sessions[0].ai![0].tags = ['vymysl' as never];
    expect(() => parseHistory(JSON.stringify(badAi))).toThrow(/sezení 1/);
  });
});

describe('import historie', () => {
  it('přidá sezení, AI a XP, nic nesmaže a podruhé neprojde', async () => {
    await d.sessions.add({ startedAt: 1, endedAt: 2, kind: 'psani', kindMinutes: { psani: 5 }, focusMinutes: 5, blocks: 0, blockLength: 50 });
    const rec = await importHistory(file(), d);
    expect(await d.sessions.count()).toBe(3);
    expect(rec.minutes).toBe(180);
    const s = await d.sessions.get(rec.sessionIds[0]);
    expect(s).toMatchObject({ manual: true, chapterKey: 'k1', focusMinutes: 120 });
    const log = (await d.aiLogs.toArray())[0];
    expect(log).toMatchObject({ sessionId: rec.sessionIds[0], level: 3, tokensCached: 2_000_000 });
    const xp = (await d.xp.toArray()).reduce((a, x) => a + x.amount, 0);
    expect(xp).toBe(180 + 5);
    expect((await d.kv.get(`ai-asked:${rec.sessionIds[1]}`))?.value).toBe('zadne');
    await expect(importHistory(file(), d)).rejects.toThrow(/už je naimportovaná/);
  });

  it('vrácení importu smaže jen jeho záznamy', async () => {
    const keep = (await d.sessions.add({ startedAt: 1, endedAt: 2, kind: 'psani', kindMinutes: { psani: 5 }, focusMinutes: 5, blocks: 0, blockLength: 50 })) as number;
    await d.xp.add({ at: 2, amount: 5, source: 'cas', ref: `session:${keep}` });
    await importHistory(file(), d);
    await removeHistory('historie-test', d);
    expect((await d.sessions.toArray()).map((s) => s.id)).toEqual([keep]);
    expect(await d.aiLogs.count()).toBe(0);
    expect((await d.xp.toArray()).map((x) => x.ref)).toEqual([`session:${keep}`]);
    expect(await d.kv.get('history:historie-test')).toBeUndefined();
    // Po vrácení jde naimportovat znovu
    await importHistory(file(), d);
    expect(await d.sessions.count()).toBe(3);
  });
});
