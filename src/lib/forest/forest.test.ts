import { describe, expect, it } from 'vitest';
import type { GroveRow } from '../groves';
import type { Mission, Session } from '../types';
import { animals, isNightSession, plantForest, treeSize, unlockedKinds, MAX_TREES_PER_GROVE } from './plant';
import { messages } from './ratatoskr';
import { scaledTree } from './scene';

const sess = (id: number, minutes: number, kind: Session['kind'] = 'psani', chapterKey?: string, endHour = 12): Session => {
  const end = new Date(2026, 11, 5, endHour).getTime();
  return { id, startedAt: end - minutes * 60_000 + id, endedAt: end, kind, kindMinutes: { [kind]: minutes }, focusMinutes: minutes, blocks: 0, blockLength: 50, chapterKey };
};
const row = (p: Partial<GroveRow>): GroveRow => ({ key: 'k1', name: 'Kap. 1', title: '', pages: 0, min: 10, max: 12, done: false, over: false, ...p });

describe('stromy ze sezení', () => {
  it('velikost podle délky: <1 h, 1–3 h, 3–5 h, 5 h+', () => {
    expect([30, 60, 179, 180, 299, 300, 600].map(treeSize)).toEqual([0, 1, 1, 2, 2, 3, 3]);
  });

  it('druh podle práce; zamčený druh roste zatím jako smrk', () => {
    const p0 = plantForest([sess(1, 90, 'reserse', 'k1')], ['k1'], 0);
    expect(p0.byGrove.k1[0]).toMatchObject({ kind: 'smrk', size: 1 });
    const p1 = plantForest([sess(1, 90, 'reserse', 'k1')], ['k1'], 1);
    expect(p1.byGrove.k1[0].kind).toBe('dub');
    expect(unlockedKinds(3).has('jerab')).toBe(true);
    // Plánování (kapradí) je k dispozici od začátku
    expect(plantForest([sess(2, 20, 'planovani')], [], 0).clearing[0].kind).toBe('kaprad');
  });

  it('bez kapitoly na mýtinu, strop stromů v háji', () => {
    const many = Array.from({ length: 30 }, (_, i) => sess(i + 1, 50, 'psani', 'k2'));
    const p = plantForest([...many, sess(99, 50)], ['k2'], 0);
    expect(p.byGrove.k2).toHaveLength(MAX_TREES_PER_GROVE);
    expect(p.byGrove.k2.at(-1)!.id).toBe(30); // nejnovější zůstávají
    expect(p.clearing).toHaveLength(1);
  });

  it('zvětšený velikán je větší než strom a sazenička menší', () => {
    expect(scaledTree('smrk', 3).length).toBeGreaterThan(scaledTree('smrk', 2).length);
    expect(scaledTree('smrk', 0).length).toBeLessThan(scaledTree('smrk', 2).length);
  });
});

describe('zvířata za milníky', () => {
  const base = { totalMinutes: 0, sessions: [], rows: [], progress: 0, references: 0, missions: [] as Mission[], submitted: false };
  const on = (x: Parameters<typeof animals>[0]) => animals(x).filter((a) => a.on).map((a) => a.id);

  it('na začátku nikdo', () => {
    expect(on(base)).toEqual([]);
  });

  it('liška 10 h, světlušky 25 h, sova po 22:00, jelen, potok, havrani, medvěd, orel', () => {
    expect(isNightSession(sess(1, 50, 'psani', undefined, 23))).toBe(true);
    expect(isNightSession(sess(1, 50, 'psani', undefined, 21))).toBe(false);
    expect(
      on({
        totalMinutes: 1500,
        sessions: [sess(1, 50, 'psani', undefined, 23)],
        rows: [row({ pages: 11 })],
        progress: 0.5,
        references: 50,
        missions: [{ title: 'Meta', size: 'milnik', tag: 'meta-ads', done: true, createdAt: 0 }],
        submitted: true,
      }),
    ).toEqual(['liska', 'sova', 'jelen', 'svetlusky', 'potok', 'havrani', 'medved', 'orel']);
  });
});

describe('Ratatoskr', () => {
  const base = {
    now: new Date(2026, 10, 29, 10),
    phase: 'den' as const,
    hasDoc: true,
    calibrated: true,
    rows: [] as GroveRow[],
    missions: [] as Mission[],
    todayMinutes: 0,
    totalMinutes: 0,
    animals: animals({ totalMinutes: 0, sessions: [], rows: [], progress: 0, references: 0, missions: [], submitted: false }),
  };

  it('bez diplomky radí připojit soubor; vždy má tip dne', () => {
    const m = messages({ ...base, hasDoc: false });
    expect(m[0].id).toBe('doc');
    expect(m.at(-1)!.id).toMatch(/^tip-/);
  });

  it('blízký milník, přerostlá kapitola, kapitola připravená k označení', () => {
    const m = messages({
      ...base,
      missions: [{ id: 1, title: 'Zdroje', size: 'milnik', due: '2026-11-30', done: false, createdAt: 0 }],
      rows: [row({ key: 'k1', name: 'Kap. 1', pages: 19, min: 13, max: 15, over: true }), row({ key: 'k2', name: 'Kap. 2', pages: 9, min: 8, max: 10 })],
    });
    const text = m.map((x) => x.text).join(' | ');
    expect(text).toContain('Milník „Zdroje“ je zítra');
    expect(text).toContain('Kap. 1 má asi 19 stran');
    expect(text).toContain('Kap. 2 je v rozsahu');
    expect(text).toContain('liška');
  });

  it('připomene zálohu jen s daty a po týdnu', () => {
    const ids = (o: Partial<typeof base> & { hasData?: boolean; backupDays?: number; storageAtRisk?: boolean }) => messages({ ...base, ...o }).map((x) => x.id);
    expect(ids({ hasData: false })).not.toContain('backup');
    expect(ids({ hasData: true, backupDays: 3 })).not.toContain('backup');
    expect(ids({ hasData: true, backupDays: 8 })).toContain('backup');
    const never = messages({ ...base, hasData: true, storageAtRisk: true }).find((x) => x.id === 'backup')!;
    expect(never.text).toContain('Ještě nemáš žádnou zálohu');
    expect(never.text).toContain('může při nedostatku místa smazat');
    expect(never.link).toBe('#/nastaveni');
  });
});
