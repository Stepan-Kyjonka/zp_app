import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { YggdrasilDB } from '../db';
import type { GroveRow } from '../groves';
import type { AiLog, Mission, Session } from '../types';
import { BADGES, bestDayMinutes, earnedBadges, isEarlySession, lightWeek, ownRootsChapters, revisedFromXp, type BadgeInput } from './logic';
import { hasIcon } from './sprites';
import { syncBadgeXp } from './store';

const t = (m: number, d: number, h = 12, min = 0) => new Date(2026, m - 1, d, h, min).getTime();
const S = (p: Partial<Session>): Session => ({
  startedAt: t(11, 10),
  endedAt: t(11, 10, 13),
  kind: 'psani',
  kindMinutes: {},
  focusMinutes: 60,
  blocks: 1,
  blockLength: 50,
  ...p,
});
const L = (p: Partial<AiLog>): AiLog => ({ at: t(11, 10), tool: 'claude', intensity: 'trochu', tags: ['napady'], level: 2, ...p });
const R = (p: Partial<GroveRow>): GroveRow => ({ key: 'k1', name: 'Kap. 1', title: '', pages: 0, min: 13, max: 15, done: false, over: false, ...p });
const base = (p: Partial<BadgeInput> = {}): BadgeInput => ({
  now: new Date(2026, 11, 1),
  sessions: [],
  aiLogs: [],
  rows: [],
  missions: [],
  words: 0,
  references: 0,
  revisedTotal: 0,
  submitted: false,
  co2: () => 1,
  ...p,
});

describe('odznaky', () => {
  it('každý odznak má ikonu a unikátní id', () => {
    expect(new Set(BADGES.map((b) => b.id)).size).toBe(BADGES.length);
    for (const b of BADGES) expect(hasIcon(b.id)).toBe(true);
  });

  it('bez dat nic', () => {
    expect(earnedBadges(base()).size).toBe(0);
  });

  it('čas: první kořen, ranní ptáče, noční sova, hodiny, maratonec', () => {
    const sessions = [
      S({ startedAt: t(11, 10, 5, 30), endedAt: t(11, 10, 10), focusMinutes: 260 }),
      S({ startedAt: t(11, 10, 14), endedAt: t(11, 10, 23), focusMinutes: 240 }),
      S({ startedAt: t(11, 12, 9), endedAt: t(11, 12, 18), focusMinutes: 1100 }),
    ];
    const e = earnedBadges(base({ sessions }));
    for (const id of ['prvni-koren', 'ranni-ptace', 'nocni-sova', 'maratonec', 'hodiny-25']) expect(e.has(id)).toBe(true);
    expect(e.has('hodiny-50')).toBe(false);
    expect(bestDayMinutes(sessions)).toBe(1100);
    expect(isEarlySession(S({ startedAt: t(11, 10, 3) }))).toBe(false);
  });

  it('dokument a mise', () => {
    const missions: Mission[] = [{ title: 'Zdroje', size: 'milnik', due: '2026-11-30', done: true, doneAt: t(11, 30, 22), createdAt: 0 }];
    const e = earnedBadges(base({ words: 10_200, references: 50, revisedTotal: 100, missions, rows: [R({ pages: 13 })] }));
    for (const id of ['slova-10k', 'hugin-munin', 'korektor', 'vcas', 'prvni-haj']) expect(e.has(id)).toBe(true);
    const late = earnedBadges(base({ missions: [{ ...missions[0], doneAt: t(12, 1, 9) }] }));
    expect(late.has('vcas')).toBe(false);
  });

  it('vlastní kořeny: hotová kapitola bez úrovně 3 přes sezení i přes den', () => {
    const sessions = [S({ id: 1, chapterKey: 'k1', endedAt: t(11, 10, 13) }), S({ id: 2, chapterKey: 'k2', endedAt: t(11, 11, 13) })];
    const rows = [R({ key: 'k1', done: true }), R({ key: 'k2', done: true })];
    expect(ownRootsChapters(rows, sessions, [L({ level: 3, sessionId: 1 })])).toEqual(['k2']);
    // úroveň 3 bez sezení ve dni, kdy se psala k2
    expect(ownRootsChapters(rows, sessions, [L({ level: 3, at: t(11, 11, 20) })])).toEqual(['k1']);
    expect(ownRootsChapters(rows, sessions, [L({ level: 2, sessionId: 1 })])).toEqual(['k1', 'k2']);
    expect(ownRootsChapters([R({ done: false })], sessions, [])).toEqual([]);
  });

  it('lehká stopa: aspoň 3 uzavřené pracovní týdny, jeden pod průměrem', () => {
    const now = new Date(2026, 11, 2);
    const weeks = [t(11, 3), t(11, 10), t(11, 17)];
    const sessions = weeks.map((w) => S({ startedAt: w, endedAt: w, focusMinutes: 180 }));
    const logs = [L({ at: t(11, 3) }), L({ at: t(11, 10) }), L({ at: t(11, 10, 14) }), L({ at: t(11, 17) })];
    expect(lightWeek(sessions, logs, () => 1, now)).toBe(true);
    expect(lightWeek(sessions.slice(0, 2), logs, () => 1, now)).toBe(false);
    // všechny týdny stejně = nikdo pod průměrem
    expect(lightWeek(sessions, [L({ at: t(11, 3) }), L({ at: t(11, 10) }), L({ at: t(11, 17) })], () => 1, now)).toBe(false);
    // rozběhnutý týden se nepočítá
    expect(lightWeek(sessions, logs, () => 1, new Date(2026, 10, 18))).toBe(false);
  });

  it('odevzdání: Yggdrasil a Čistý pramen podle úrovně 3', () => {
    const three = [1, 2, 3].map((i) => L({ level: 3, at: t(11, i) }));
    expect(earnedBadges(base({ submitted: true, aiLogs: three })).has('cisty-pramen')).toBe(true);
    const four = [...three, L({ level: 3 })];
    const e = earnedBadges(base({ submitted: true, aiLogs: four }));
    expect(e.has('cisty-pramen')).toBe(false);
    expect(e.has('yggdrasil')).toBe(true);
  });

  it('Kalliopé: Úvod i Závěr hotové', () => {
    expect(earnedBadges(base({ rows: [R({ key: 'uvod', done: true }), R({ key: 'zaver', done: true })] })).has('kalliope')).toBe(true);
    expect(earnedBadges(base({ rows: [R({ key: 'uvod', done: true })] })).has('kalliope')).toBe(false);
  });

  it('upravené odstavce z XP za revize', () => {
    expect(revisedFromXp([{ source: 'revize', amount: 60 }, { source: 'revize', amount: 9 }, { source: 'cas', amount: 50 }])).toBe(34);
  });

  it('XP za odznak jen jednou', async () => {
    const d = new YggdrasilDB(`t-b-${Math.random()}`);
    await d.open();
    expect(await syncBadgeXp(['prvni-koren', 'nocni-sova'], d)).toEqual(['prvni-koren', 'nocni-sova']);
    expect(await syncBadgeXp(['prvni-koren', 'maratonec'], d)).toEqual(['maratonec']);
    expect((await d.xp.toArray()).reduce((a, x) => a + x.amount, 0)).toBe(150);
  });
});
