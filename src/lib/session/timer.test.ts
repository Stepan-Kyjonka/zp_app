import { describe, expect, it } from 'vitest';
import { resample, stageSprite } from './growth';
import * as T from './timer';

const MIN = 60_000;
const t0 = new Date(2026, 11, 5, 9, 0).getTime();

describe('časovač bloků', () => {
  it('odpočítává 50 min a pauza se nepočítá', () => {
    let s = T.startFocus({ ...T.INITIAL }, t0);
    expect(T.remainingMs(s, t0)).toBe(50 * MIN);
    s = T.pause(s, t0 + 10 * MIN);
    expect(T.elapsedMs(s, t0 + 30 * MIN)).toBe(10 * MIN); // stojí
    s = T.resume(s, t0 + 30 * MIN);
    expect(T.elapsedMs(s, t0 + 35 * MIN)).toBe(15 * MIN);
    expect(T.phaseEndsAt(s)).toBe(t0 + 70 * MIN);
  });

  it('dokončený blok: minuty, bonus a přechod do pauzy', () => {
    const s = T.startFocus({ ...T.INITIAL }, t0);
    const r = T.tick(s, t0 + 50 * MIN + 500);
    expect(r.ended).toBe('focus');
    expect(r.live).toBe(true);
    expect(r.state.phase).toBe('break');
    expect(r.state.startedAt).toBe(t0 + 50 * MIN);
    expect(r.block).toMatchObject({ minutes: 50, completed: true, bonusXp: 10, endedAt: t0 + 50 * MIN, kindMinutes: { psani: 50 } });
  });

  it('po návratu z uspání dopočítá blok i pauzu, ale nezazvoní', () => {
    const s = T.startFocus({ ...T.INITIAL }, t0);
    const r = T.tick(s, t0 + 3 * 60 * MIN);
    expect(r.state.phase).toBe('idle');
    expect(r.block?.minutes).toBe(50); // nikdy víc než délka bloku
    expect(r.live).toBe(false);
  });

  it('25/5 dává bonus +5', () => {
    const s = T.startFocus({ ...T.INITIAL, preset: '25/5' }, t0);
    expect(T.tick(s, t0 + 25 * MIN).block).toMatchObject({ minutes: 25, bonusXp: 5, blockLength: 25 });
  });

  it('předčasné ukončení: odpracované minuty bez bonusu, pod minutu nic', () => {
    const s = T.startFocus({ ...T.INITIAL }, t0);
    expect(T.finishFocus(s, t0 + 40 * 1000)).toBeNull();
    expect(T.finishFocus(s, t0 + 17.5 * MIN)).toMatchObject({ minutes: 17, completed: false, bonusXp: 0 });
  });

  it('změna druhu práce během bloku rozdělí minuty', () => {
    let s = T.startFocus({ ...T.INITIAL }, t0);
    s = T.setKind(s, 'reserse', t0 + 20 * MIN);
    s = T.setKind(s, 'psani', t0 + 35 * MIN);
    const b = T.tick(s, t0 + 50 * MIN).block!;
    expect(b.kindMinutes).toEqual({ psani: 35, reserse: 15 });
    expect(T.dominantKind(b.kindMinutes, 'data')).toBe('psani');
  });

  it('rozdělení minut sedí na součet', () => {
    const km = T.splitMinutes(
      [
        { kind: 'psani', atMs: 0 },
        { kind: 'data', atMs: 10.5 * MIN },
        { kind: 'korektura', atMs: 20.7 * MIN },
      ],
      30 * MIN,
    );
    expect(Object.values(km).reduce((a, b) => a + (b ?? 0), 0)).toBe(30);
  });

  it('fáze stromu 1–8 během bloku', () => {
    const s = T.startFocus({ ...T.INITIAL }, t0);
    expect(T.treeStage(s, t0)).toBe(1);
    expect(T.treeStage(s, t0 + 6.25 * MIN)).toBe(2);
    expect(T.treeStage(s, t0 + 49 * MIN)).toBe(8);
  });

  it('sezení navazuje jen ve stejný den a do 2 h', () => {
    const end = new Date(2026, 11, 5, 10, 0).getTime();
    expect(T.continuesSession(end, end + 90 * MIN)).toBe(true);
    expect(T.continuesSession(end, end + 3 * 60 * MIN)).toBe(false);
    expect(T.continuesSession(new Date(2026, 11, 5, 23, 30).getTime(), new Date(2026, 11, 6, 0, 10).getTime())).toBe(false);
    expect(T.continuesSession(undefined, end)).toBe(false);
  });

  it('formáty času', () => {
    expect(T.clockText(50 * MIN)).toBe('50:00');
    expect(T.clockText(61 * 1000 + 1)).toBe('01:02');
    expect(T.durationText(100)).toBe('1 h 40 min');
    expect(T.durationText(35)).toBe('35 min');
    expect(T.durationText(120)).toBe('2 h');
  });
});

describe('rostoucí strom', () => {
  it('nejbližší soused zachová tvar', () => {
    expect(resample(['AB', 'CD'], 4, 2)).toEqual(['AABB', 'CCDD']);
    expect(resample(['AB', 'CD'], 2, 4)).toEqual(['AB', 'AB', 'CD', 'CD']);
  });

  it('strom roste monotónně a vejde se do plátna', () => {
    for (const kind of ['smrk', 'dub', 'briza', 'jerab', 'kaprad'] as const) {
      let prev = 0;
      for (let st = 1; st <= 8; st++) {
        const rows = stageSprite(kind, st);
        expect(rows.length).toBeGreaterThanOrEqual(prev);
        expect(rows.length).toBeLessThanOrEqual(28);
        expect(Math.max(...rows.map((r) => r.length))).toBeLessThanOrEqual(32);
        prev = rows.length;
      }
    }
  });
});
