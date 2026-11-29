import { describe, expect, it } from 'vitest';
import { buildContext, type ContextInput } from './context';
import type { GroveRow } from './groves';
import type { Forecast } from './progress';

const now = new Date(2026, 11, 5, 18, 0);
const row = (p: Partial<GroveRow>): GroveRow => ({ key: 'k1', name: 'Kap. 1', title: 'Teorie', pages: 5, min: 13, max: 15, done: false, over: false, ...p });
const forecast: Forecast = {
  state: 'tesne',
  reserveDays: 3,
  daysLeft: 116,
  pace: 1,
  workRatio: 0.3,
  workDaysInWindow: 6,
  remainingPages: 20,
  extraWorkDays: 0,
  text: 'Rezerva jen 3 dny.',
  hint: 'Stačí málo: jeden pracovní den navíc za měsíc rezervu vrátí.',
};

function input(p: Partial<ContextInput> = {}): ContextInput {
  return {
    now,
    rows: [
      row({ key: 'uvod', name: 'Úvod', title: 'Úvod', pages: 0, min: 4, max: 5 }),
      row({ pages: 20.4, over: true, title: 'Teorie | marketing' }),
      row({ key: 'k2', name: 'Kap. 2', title: 'Analýza', pages: 9, min: 8, max: 10 }),
    ],
    sections: [
      { key: 'k1', title: 'Teorie', words: 0, chars: 0, citations: 0, footnotes: 0, figures: 0, tables: 0, subheadings: [{ level: 2, title: 'Komunikační mix' }, { level: 3, title: 'Sociální sítě' }] },
    ],
    body: { words: 7560, chars: 50000, citations: 85, footnotes: 0, figures: 3, tables: 2 },
    references: 32,
    progress: { total: 0.42, pages: { share: 0.5, value: 27.4, target: 55 }, chapters: { share: 0, done: 0, count: 3 }, milestones: { share: 0, done: 0, count: 2 } },
    scope: { min: 45, target: 55, max: 65 },
    forecast,
    missions: [
      { id: 1, title: 'Odevzdání', due: '2027-03-31', size: 'milnik', tag: 'odevzdani', note: 'pracovní termín, neověřený', done: false, createdAt: 1 },
      { id: 2, title: 'Zdroje', due: '2026-11-30', size: 'milnik', done: false, createdAt: 2 },
      { id: 3, title: 'Zkrátit kap. 1', due: '2026-12-07', size: 'velky', chapterKey: 'k1', done: false, createdAt: 3 },
      { id: 4, title: 'Hotový úkol', size: 'maly', done: true, createdAt: 4 },
    ],
    sessions: [
      { startedAt: now.getTime() - 3 * 3_600_000, endedAt: now.getTime() - 3_600_000, kind: 'psani', kindMinutes: { psani: 90, korektura: 30 }, focusMinutes: 120, blocks: 2, blockLength: 50, chapterKey: 'k1' },
    ],
    aiLogs: [
      { at: 1, tool: 'claude', intensity: 'trochu', tags: ['zdroje'], level: 2 },
      { at: 2, tool: 'claude', intensity: 'hodne', tags: ['text'], level: 3 },
    ],
    deadline: '2027-03-31',
    level: 'Mladý strom',
    xp: 3200,
    roots: { minutes: 720, days: 6, rings: 2 },
    docTakenAt: now.getTime(),
    ...p,
  };
}

describe('kontext pro Clauda', () => {
  const md = buildContext(input());

  it('hlavička, postup, rozsah a termín', () => {
    expect(md).toContain('# Stav diplomky k 5. 12. 2026');
    expect(md).toContain('Celkový postup k odevzdání: **42 %**');
    expect(md).toContain('27,4 z 55 stran (plán 45–65)');
    expect(md).toContain('7 560 slov, 85 citací v textu, 32 položek literatury');
    expect(md).toContain('Termín odevzdání: 31. 3. 2027 (za 116 dní), pracovní termín, neověřený');
    expect(md).toContain('Harmonogram: skluz 5 dní');
  });

  it('tabulka kapitol se stavem a bez rozbití svislou čárou', () => {
    expect(md).toContain('| Úvod: Úvod | 0 | 4–5 | nezačatá |');
    expect(md).toContain('| Kap. 1: Teorie / marketing | 20,4 | 13–15 | přerostla plán o 5,4 str. |');
    expect(md).toContain('| Kap. 2: Analýza | 9 | 8–10 | v rozsahu |');
  });

  it('osnova s podnadpisy', () => {
    expect(md).toContain('- Teorie\n  - Komunikační mix\n    - Sociální sítě');
  });

  it('další kroky jen otevřené úkoly, harmonogram s milníky', () => {
    expect(md).toContain('- Zkrátit kap. 1 (za 2 dny, Kap. 1)');
    expect(md).not.toContain('Hotový úkol');
    expect(md).toContain('- [ ] Zdroje: 30. 11. 2026');
  });

  it('týden, AI a upozornění', () => {
    expect(md).toContain('- 2 h soustředěné práce (1 den práce): psaní 1,5 h, korektura 30 min');
    expect(md).toContain('- Pracoval jsem na: Kap. 1');
    expect(md).toContain('úroveň 1 (korektura) 0×, úroveň 2 (podpora obsahu) 1×, úroveň 3 (převzetí výstupu) 1×');
    expect(md).toContain('Kap. 1 přerostla plán (20,4 str., plán nejvýš 15)');
    expect(md).toContain('Stačí málo');
  });

  it('bez načtené diplomky a bez dat nespadne', () => {
    const empty = buildContext(input({ rows: [], sections: [], body: undefined, missions: [], sessions: [], aiLogs: [], docTakenAt: undefined }));
    expect(empty).toContain('Diplomka zatím není v appce načtená');
    expect(empty).toContain('Žádné otevřené úkoly');
    expect(empty).toContain('Žádné zaznamenané sezení');
    expect(empty).not.toContain('## Kapitoly');
    expect(empty).not.toContain('Využití AI');
  });
});
