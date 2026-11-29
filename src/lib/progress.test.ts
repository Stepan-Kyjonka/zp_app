import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { YggdrasilDB } from './db';
import type { GroveRow } from './groves';
import { forecast, overallProgress, roots, weekKey, workDays } from './progress';
import { defaultTargets } from './thesis';
import type { DocStats, SectionStats, Session, Snapshot } from './types';
import { docDayXp, setChapterDone, syncDocXp, xpBySource } from './xp';

const row = (p: Partial<GroveRow>): GroveRow => ({ key: 'k1', name: 'Kap. 1', title: '', pages: 0, min: 10, max: 12, done: false, over: false, ...p });
const DAY = 86_400_000;

describe('celkový progress', () => {
  it('60 % rozsah s horní hranicí kapitol, 25 % hotové kapitoly, 15 % milníky', () => {
    const rows = [row({ key: 'k1', pages: 20, min: 13, max: 15, done: true }), row({ key: 'k2', pages: 5, min: 8, max: 10 })];
    const p = overallProgress(rows, 55, { done: 1, count: 5 });
    expect(p.pages.value).toBe(20); // 15 + 5, přerostlá kap. 1 jen do 15
    expect(p.chapters.share).toBeCloseTo(14 / 23, 5);
    expect(p.total).toBeCloseTo(0.6 * (20 / 55) + 0.25 * (14 / 23) + 0.15 * 0.2, 5);
  });

  it('prázdný stav = 0', () => {
    expect(overallProgress([], 55, { done: 0, count: 0 }).total).toBe(0);
  });
});

describe('prognóza', () => {
  const now = new Date(2027, 0, 1, 12);
  const base = { now, deadline: new Date(2027, 2, 31), target: 55, windowStart: new Date(now.getTime() - 27 * DAY) };

  it('málo dat do 3 pracovních dní', () => {
    expect(forecast({ ...base, pagesNow: 30, pagesAtStart: 28, workDaysInWindow: 2 }).state).toBe('malo-dat');
  });

  it('stíháš: 8 pracovních dní za 4 týdny, 1,5 str./den', () => {
    // 89 dní do termínu × 8/28 ≈ 25 prac. dní; potřeba 13/1,5 ≈ 8,7
    const f = forecast({ ...base, pagesNow: 42, pagesAtStart: 30, workDaysInWindow: 8 });
    expect(f.state).toBe('stihas');
    expect(f.pace).toBeCloseTo(1.5, 5);
    expect(f.reserveDays).toBeGreaterThan(7);
  });

  it('skluz s návrhem pracovních dní navíc', () => {
    // 0,25 str./den: potřeba 25/0,25 = 100 prac. dní, k dispozici ~25
    const f = forecast({ ...base, pagesNow: 30, pagesAtStart: 28, workDaysInWindow: 8 });
    expect(f.state).toBe('skluz');
    expect(f.extraWorkDays).toBeGreaterThan(0);
    expect(f.hint).toMatch(/Přidej asi/);
  });

  it('těsně při rezervě pod týden', () => {
    // potřeba 13 / 0,5 = 26 prac. dní, k dispozici 89 × 8/28 ≈ 25,4 → skluz ~2 dny; ladíme na těsně
    const f = forecast({ ...base, pagesNow: 42, pagesAtStart: 38, workDaysInWindow: 8, deadline: new Date(2027, 3, 3) });
    expect(['tesne', 'stihas']).toContain(f.state);
    expect(f.reserveDays).toBeGreaterThanOrEqual(0);
  });

  it('bez přírůstku stran = skluz s vlídným vysvětlením; rozsah splněn = hotovo', () => {
    expect(forecast({ ...base, pagesNow: 30, pagesAtStart: 30, workDaysInWindow: 5 }).state).toBe('skluz');
    expect(forecast({ ...base, pagesNow: 56, pagesAtStart: 50, workDaysInWindow: 5 }).state).toBe('hotovo');
  });
});

const sess = (start: number, minutes: number): Session => ({
  startedAt: start,
  endedAt: start + minutes * 60_000,
  kind: 'psani',
  kindMinutes: { psani: minutes },
  focusMinutes: minutes,
  blocks: 0,
  blockLength: 50,
});

describe('kořeny a pracovní dny', () => {
  it('pracovní den od 15 minut; letokruh = týden s prací', () => {
    const mon = new Date(2026, 11, 7, 9).getTime(); // pondělí
    const s = [sess(mon, 120), sess(mon + DAY, 10), sess(mon + 7 * DAY, 50)];
    expect(roots(s)).toEqual({ minutes: 180, days: 2, rings: 2 });
    expect(weekKey(new Date(2026, 11, 13))).toBe('2026-12-07'); // neděle patří k pondělí 7.
  });

  it('den se změnou dokumentu je pracovní', () => {
    const t = new Date(2026, 11, 9, 10).getTime();
    const snap = { takenAt: t } as Snapshot;
    expect(workDays([], [snap], 0, t + 1).size).toBe(1);
  });
});

describe('výchozí cíle kapitol z profilu', () => {
  it('kap. 1 13–15, kap. 2 8–10, kap. 3 12–15, kap. 4 10–12', () => {
    const secs = ['uvod', 'k1', 'k2', 'k3', 'k4', 'zaver'].map((key) => ({ key, title: key }) as SectionStats);
    const t = Object.fromEntries(defaultTargets(secs).map((x) => [x.key, [x.min, x.max]]));
    expect(t).toEqual({ uvod: [4, 5], k1: [13, 15], k2: [8, 10], k3: [12, 15], k4: [10, 12], zaver: [2, 2] });
  });
});

// ===== XP z dokumentu a kapitol =====

function stats(hashes: string[], words: number, k1chars: number): DocStats {
  const sec = (key: string, chars: number): SectionStats => ({ key, title: key, words: 0, chars, citations: 0, footnotes: 0, figures: 0, tables: 0, subheadings: [] });
  return {
    sections: [sec('k1', k1chars)],
    body: { words, chars: k1chars, citations: 0, footnotes: 0, figures: 0, tables: 0 },
    references: 0,
    appendices: 0,
    wordApp: {},
    paragraphHashes: hashes,
    warnings: [],
  };
}

let d: YggdrasilDB;
let n = 0;
beforeEach(() => {
  d = new YggdrasilDB(`xp-${n++}`);
});
const sum = async () => (await d.xp.toArray()).reduce((a, e) => a + e.amount, 0);

describe('XP z dokumentu', () => {
  it('denní XP: 2 za odstavec, 3 za 100 slov, strop 60', () => {
    expect(docDayXp(5, 250)).toEqual({ revize: 10, slova: 6 });
    expect(docDayXp(100, 9000)).toEqual({ revize: 60, slova: 60 });
    expect(docDayXp(0, -400)).toEqual({ revize: 0, slova: 0 });
  });

  it('během dne XP neklesá a kapitola v rozsahu dá 200 jednou', async () => {
    const now = new Date(2026, 11, 5, 15);
    const t0 = new Date(2026, 11, 4, 20).getTime();
    await d.kv.put({ key: 'calibration', value: { charsPerPage: 1000 } });
    await d.chapters.add({ key: 'k1', title: 'k1', min: 10, max: 12, done: false });
    await d.snapshots.add({ takenAt: t0, fileModified: t0, fileName: 'a', stats: stats(['a', 'b', 'c'], 1000, 9000) });
    await d.snapshots.add({ takenAt: now.getTime() - 3_600_000, fileModified: 1, fileName: 'a', stats: stats(['a', 'B', 'C', 'd'], 1300, 10500) });
    await syncDocXp(d, now);
    // 2 upravené odstavce = 4, +300 slov = 9, kap. 1 má 10,5 str. ≥ 10 → 200
    expect(await sum()).toBe(213);
    // Krácení odpoledne: XP za den nespadne, 200 za kapitolu se nebere
    await d.snapshots.add({ takenAt: now.getTime(), fileModified: 2, fileName: 'a', stats: stats(['a', 'B', 'C'], 1100, 8000) });
    await syncDocXp(d, now);
    expect(await sum()).toBe(213);
    expect(xpBySource(await d.xp.toArray())[0]).toMatchObject({ source: 'kapitola-rozsah', amount: 200 });
  });

  it('hotová kapitola +300 a jde vrátit', async () => {
    await d.chapters.add({ key: 'k2', title: 'k2', min: 8, max: 10, done: false });
    await setChapterDone('k2', true, d);
    await setChapterDone('k2', true, d);
    expect(await sum()).toBe(300);
    expect((await d.chapters.get('k2'))!.done).toBe(true);
    await setChapterDone('k2', false, d);
    expect(await sum()).toBe(0);
  });
});
