import { describe, expect, it } from 'vitest';
import { baselineFor, compare, progressSince, startOfDay } from './diff';
import type { DocStats, Snapshot } from './types';

const cal = { charsPerPage: 1800 };

function snap(takenAt: number, hashes: string[], words: number, chars = words * 6): Snapshot {
  const stats: DocStats = {
    sections: [],
    body: { words, chars, citations: 0, footnotes: 0, figures: 0, tables: 0 },
    references: 0,
    appendices: 0,
    wordApp: {},
    paragraphHashes: hashes,
    warnings: [],
  };
  return { takenAt, fileModified: takenAt, fileName: 'x.docx', stats };
}

const DAY = new Date(2026, 11, 5);
const today = startOfDay(DAY);
const H = 3_600_000;

describe('compare', () => {
  it('rozliší upravené, nové a smazané odstavce', () => {
    const a = snap(0, ['a', 'b', 'c', 'd'], 100);
    const b = snap(1, ['a', 'B2', 'c', 'e', 'f'], 130); // b→B2 a d→e upraveno, f nový
    const p = compare(a, b, cal);
    expect(p.revised).toBe(2);
    expect(p.added).toBe(1);
    expect(p.removed).toBe(0);
    expect(p.wordsDelta).toBe(30);
    expect(p.pagesDelta).toBeCloseTo((30 * 6) / 1800, 5);
  });

  it('mazání není ztráta: smazané odstavce se jen spočítají', () => {
    const p = compare(snap(0, ['a', 'b', 'c'], 90), snap(1, ['a'], 30), cal);
    expect(p.removed).toBe(2);
    expect(p.wordsDelta).toBe(-60);
  });
});

describe('dnešní pokrok', () => {
  it('výchozím bodem je poslední snapshot před dneškem', () => {
    const s = [snap(today - 30 * H, ['a'], 10), snap(today - 2 * H, ['a', 'b'], 20), snap(today + 5 * H, ['a', 'b', 'c'], 50)];
    expect(baselineFor(s, today)?.stats.body.words).toBe(20);
    expect(progressSince(s, today, cal).wordsDelta).toBe(30);
  });

  it('první připojení dnes se nepočítá jako dnešní výkon', () => {
    const s = [snap(today + 1 * H, ['a', 'b'], 7000), snap(today + 3 * H, ['a', 'b', 'c'], 7100)];
    expect(progressSince(s, today, cal).wordsDelta).toBe(100);
  });

  it('bez dnešního snapshotu je dnešní pokrok nulový', () => {
    const s = [snap(today - 5 * H, ['a'], 10)];
    expect(progressSince(s, today, cal).wordsDelta).toBe(0);
    expect(progressSince([], today, cal).revised).toBe(0);
  });
});
