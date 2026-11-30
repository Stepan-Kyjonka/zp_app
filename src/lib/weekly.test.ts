import { describe, expect, it } from 'vitest';
import type { DocStats, SectionStats, Session, Snapshot } from './types';
import { addWeeks, axisMaxHours, docDelta, hoursText, weeksTrend, weekStartOf, weekSummary } from './weekly';

const cal = { charsPerPage: 1000 };
const H = 3_600_000;
// Pondělí 30. 11. 2026
const MON = new Date(2026, 10, 30);
const at = (day: number, hour: number) => new Date(2026, 10, 30 + day, hour).getTime();

function sess(endedAt: number, minutes: number, p: Partial<Session> = {}): Session {
  return {
    startedAt: endedAt - minutes * 60_000,
    endedAt,
    kind: 'psani',
    kindMinutes: { psani: minutes },
    focusMinutes: minutes,
    blocks: Math.floor(minutes / 50),
    blockLength: 50,
    ...p,
  };
}

function section(key: string, chars: number): SectionStats {
  return { key, title: key, words: chars / 6, chars, citations: 0, footnotes: 0, figures: 0, tables: 0, subheadings: [] };
}

function snap(takenAt: number, sections: SectionStats[], hashes: string[]): Snapshot {
  const chars = sections.reduce((a, s) => a + s.chars, 0);
  const stats: DocStats = {
    sections,
    body: { words: chars / 6, chars, citations: 0, footnotes: 0, figures: 0, tables: 0 },
    references: 0,
    appendices: 0,
    wordApp: {},
    paragraphHashes: hashes,
    warnings: [],
  };
  return { takenAt, fileModified: takenAt, fileName: 'x.docx', stats };
}

describe('týden', () => {
  it('začíná pondělím, i když je neděle', () => {
    expect(weekStartOf(new Date(2026, 11, 6, 23)).getTime()).toBe(MON.getTime());
    expect(weekStartOf(MON).getTime()).toBe(MON.getTime());
    expect(addWeeks(MON, -1).getDate()).toBe(23);
  });

  it('sečte minuty po dnech a druzích, najde nejlepší den', () => {
    const s = weekSummary({
      start: new Date(2026, 11, 2),
      sessions: [
        sess(at(0, 12), 120),
        sess(at(2, 18), 300, { kind: 'reserse', kindMinutes: { reserse: 200, psani: 100 } }),
        sess(at(2, 23), 10),
        sess(at(-1, 20), 600), // neděle předchozího týdne
        sess(at(7, 1), 60), // pondělí dalšího týdne
      ],
      snapshots: [],
      xp: [
        { at: at(0, 12), amount: 120, source: 'cas' },
        { at: at(-1, 12), amount: 999, source: 'cas' },
      ],
      targets: [],
      cal,
    });
    expect(s.minutes).toBe(430);
    expect(s.days.map((d) => d.minutes)).toEqual([120, 0, 310, 0, 0, 0, 0]);
    expect(s.days[2].byKind.reserse).toBe(200);
    expect(s.days[2].byKind.psani).toBe(110);
    expect(s.kinds.map((k) => k.kind)).toEqual(['psani', 'korektura', 'reserse', 'planovani', 'data']);
    expect(s.kinds[0].minutes).toBe(230);
    expect(s.bestDay?.key).toBe('2026-12-02');
    expect(s.workDays).toBe(2);
    expect(s.sessions).toBe(3);
    expect(s.xp).toBe(120);
    expect(s.trees).toEqual({ 0: 1, 1: 1, 2: 0, 3: 1 });
    expect(s.doc).toBeUndefined();
  });

  it('minuty bez rozpisu druhu připadnou převažujícímu druhu', () => {
    const s = weekSummary({ start: MON, sessions: [sess(at(1, 10), 90, { kind: 'korektura', kindMinutes: {} })], snapshots: [], xp: [], targets: [], cal });
    expect(s.days[1].byKind.korektura).toBe(90);
  });

  it('prázdný týden nemá nejlepší den', () => {
    const s = weekSummary({ start: MON, sessions: [], snapshots: [], xp: [], targets: [], cal });
    expect(s.bestDay).toBeUndefined();
    expect(s.minutes).toBe(0);
  });
});

describe('dokument za týden', () => {
  const from = MON.getTime();
  const to = addWeeks(MON, 1).getTime();

  it('počítá od poslední verze před pondělím', () => {
    const d = docDelta(
      [
        snap(from - 30 * H, [section('uvod', 1000), section('k1', 5000)], ['a']),
        snap(from - H, [section('uvod', 2000), section('k1', 5000)], ['a', 'b']),
        snap(from + 50 * H, [section('uvod', 2000), section('k1', 8000)], ['a', 'B', 'c']),
      ],
      from,
      to,
      [],
      cal,
    )!;
    expect(d.chapters.find((c) => c.key === 'k1')?.delta).toBeCloseTo(3, 5);
    expect(d.chapters.find((c) => c.key === 'uvod')?.delta).toBeCloseTo(0, 5);
    expect(d.pagesDelta).toBeCloseTo(3, 5);
    expect(d.revised).toBe(1);
    expect(d.added).toBe(1);
  });

  it('první připojení v týdnu se nepočítá jako výkon', () => {
    const d = docDelta([snap(from + H, [section('k1', 9000)], ['a'])], from, to, [], cal)!;
    expect(d.pagesDelta).toBe(0);
    expect(d.chapters[0].delta).toBe(0);
  });

  it('nová kapitola v týdnu začíná od nuly', () => {
    const d = docDelta([snap(from - H, [section('k1', 1000)], ['a']), snap(from + H, [section('k1', 1000), section('k2', 2000)], ['a', 'b'])], from, to, [], cal)!;
    expect(d.chapters.find((c) => c.key === 'k2')).toMatchObject({ before: 0, delta: 2 });
  });
});

describe('formát', () => {
  it('hodiny a osa', () => {
    expect(hoursText(45)).toBe('45 min');
    expect(hoursText(120)).toBe('2 h');
    expect(hoursText(200)).toBe('3 h 20 min');
    expect(axisMaxHours(0)).toEqual({ max: 1, step: 1 });
    expect(axisMaxHours(310)).toEqual({ max: 6, step: 2 });
    expect(axisMaxHours(700)).toEqual({ max: 12, step: 4 });
  });
});

describe('trend po týdnech', () => {
  it('12 týdnů končících zadaným, minuty a pracovní dny', () => {
    const sessions = [sess(at(0, 10), 50), sess(at(0, 18), 30), sess(at(2, 10), 10), sess(at(-7, 10), 120), sess(at(-200, 10), 60)];
    const t = weeksTrend(sessions, new Date(2026, 11, 3), 12);
    expect(t).toHaveLength(12);
    expect(t[11].start).toEqual(MON);
    expect(t[11]).toMatchObject({ minutes: 90, workDays: 1 });
    expect(t[10]).toMatchObject({ minutes: 120, workDays: 1 });
    expect(t.slice(0, 10).every((w) => w.minutes === 0)).toBe(true);
    expect(t[0].start).toEqual(addWeeks(MON, -11));
  });
});
