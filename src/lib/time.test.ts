import { describe, expect, it } from 'vitest';
import { dayKey, daysBetween, phaseOf, seasonOf } from './time';
import { levelFor } from './levels';

describe('denní doba', () => {
  it('rozdělí den na ráno, den, soumrak a noc', () => {
    const at = (h: number) => new Date(2026, 10, 29, h, 30);
    expect(phaseOf(at(4))).toBe('noc');
    expect(phaseOf(at(6))).toBe('rano');
    expect(phaseOf(at(12))).toBe('den');
    expect(phaseOf(at(18))).toBe('soumrak');
    expect(phaseOf(at(22))).toBe('noc');
  });
});

describe('roční období', () => {
  it('používá meteorologická období', () => {
    expect(seasonOf(new Date(2026, 11, 1))).toBe('zima');
    expect(seasonOf(new Date(2027, 1, 28))).toBe('zima');
    expect(seasonOf(new Date(2027, 2, 1))).toBe('jaro');
    expect(seasonOf(new Date(2027, 6, 1))).toBe('leto');
    expect(seasonOf(new Date(2026, 10, 29))).toBe('podzim');
  });
});

describe('data', () => {
  it('dayKey je lokální datum', () => {
    expect(dayKey(new Date(2027, 2, 31, 23, 59))).toBe('2027-03-31');
  });
  it('počítá dny do odevzdání', () => {
    expect(daysBetween(new Date(2026, 10, 29), new Date(2027, 2, 31))).toBe(122);
  });
});

describe('úrovně', () => {
  it('odpovídají prahům z návrhu', () => {
    expect(levelFor(0).level.name).toBe('Semínko');
    expect(levelFor(499).level.name).toBe('Semínko');
    expect(levelFor(500).level.name).toBe('Klíček');
    expect(levelFor(4120).level.name).toBe('Strom');
    expect(levelFor(4120).next?.name).toBe('Háj');
    expect(levelFor(99999).level.name).toBe('Prales');
    expect(levelFor(100, true).level.name).toBe('Yggdrasil');
  });
});

describe('české tvary', () => {
  it('skloňuje podle čísla', async () => {
    const { plural } = await import('./time');
    expect([0, 1, 2, 4, 5, 11, 2.5].map((n) => plural(n, 'obrázek', 'obrázky', 'obrázků'))).toEqual([
      'obrázků', 'obrázek', 'obrázky', 'obrázky', 'obrázků', 'obrázků', 'obrázky',
    ]);
  });
});
