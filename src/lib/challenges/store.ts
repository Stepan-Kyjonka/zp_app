/**
 * Výzvy v databázi: stav období v kv (`vyzvy:d:<den>`, `vyzvy:w:<pondělí>`),
 * XP v účetní knize s odkazem `vyzva:<období>:<id>` (+30 denní, +100 týdenní).
 * Měřitelné výzvy splní `syncChallenges` sama, jakmile data dosáhnou cíle.
 */
import { db as defaultDb, type YggdrasilDB } from '../db';
import { startOfDay } from '../diff';
import { DEFAULT_CHARS_PER_PAGE, type Calibration } from '../pages';
import { dayKey } from '../time';
import { docDelta, kindSplit, weekStartOf } from '../weekly';
import {
  CHALLENGE_XP,
  emptyState,
  newlyMet,
  periodKey,
  rerollOffer,
  togglePick,
  type ChallengeScope,
  type ChallengeState,
  type PeriodMetrics,
} from './logic';

export interface Period {
  scope: ChallengeScope;
  key: string;
  from: number;
  to: number;
}

/** Aktuální den a týden (po–ne) */
export function periodOf(scope: ChallengeScope, now: Date): Period {
  const start = scope === 'den' ? new Date(startOfDay(now)) : weekStartOf(now);
  const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + (scope === 'den' ? 1 : 7));
  return { scope, key: periodKey(scope, dayKey(start)), from: start.getTime(), to: end.getTime() };
}

const kvKey = (p: Period) => `vyzvy:${p.key}`;
const xpRef = (p: Period, id: string) => `vyzva:${p.key}:${id}`;

export async function loadState(p: Period, d: YggdrasilDB = defaultDb): Promise<ChallengeState> {
  return ((await d.kv.get(kvKey(p)))?.value as ChallengeState | undefined) ?? emptyState(p.scope, p.key);
}

async function save(p: Period, s: ChallengeState, d: YggdrasilDB): Promise<void> {
  await d.kv.put({ key: kvKey(p), value: s });
}

/** Co appka za období naměřila (čas, bloky, dokument, mise) */
export async function periodMetrics(p: Pick<Period, 'from' | 'to'>, d: YggdrasilDB = defaultDb): Promise<PeriodMetrics> {
  const end = (s: { endedAt?: number; startedAt: number }) => s.endedAt ?? s.startedAt;
  const sessions = (await d.sessions.toArray()).filter((s) => end(s) >= p.from && end(s) < p.to);
  let minutes = 0;
  let writing = 0;
  let research = 0;
  let blocks = 0;
  for (const s of sessions) {
    minutes += s.focusMinutes;
    blocks += s.blocks;
    const k = kindSplit(s);
    writing += k.psani ?? 0;
    research += k.reserse ?? 0;
  }
  const missionsDone = (await d.missions.toArray()).filter((m) => m.done && m.doneAt && m.doneAt >= p.from && m.doneAt < p.to).length;

  const inPeriod = await d.snapshots.where('takenAt').between(p.from, p.to, true, false).toArray();
  const before = await d.snapshots.where('takenAt').below(p.from).last();
  const snaps = before ? [before, ...inPeriod] : inPeriod;
  const cal = ((await d.kv.get('calibration'))?.value as Calibration | undefined) ?? { charsPerPage: DEFAULT_CHARS_PER_PAGE };
  const doc = docDelta(snaps, p.from, p.to, await d.chapters.toArray(), cal);
  const base = before ?? inPeriod[0];
  const last = inPeriod[inPeriod.length - 1];

  return {
    minutes,
    writingMinutes: writing,
    researchMinutes: research,
    blocks,
    missionsDone,
    revised: doc?.revised,
    bestChapterPages: doc ? Math.max(0, ...doc.chapters.map((c) => c.delta)) : undefined,
    referencesDelta: base && last ? last.stats.references - base.stats.references : undefined,
  };
}

/** Vybrat / zrušit výběr výzvy */
export async function pick(p: Period, id: string, d: YggdrasilDB = defaultDb): Promise<void> {
  await d.transaction('rw', d.kv, async () => save(p, togglePick(await loadState(p, d), id), d));
}

/** Nabídnout jiné tři (jen dokud není nic vybráno) */
export async function reroll(p: Period, d: YggdrasilDB = defaultDb): Promise<void> {
  await d.transaction('rw', d.kv, async () => save(p, rerollOffer(await loadState(p, d), p.scope, p.key), d));
}

/** Ruční odškrtnutí (nebo vrácení – XP se odebere). Vrátí připsané XP. */
export async function setManualDone(p: Period, id: string, done: boolean, d: YggdrasilDB = defaultDb, now = Date.now()): Promise<number> {
  return d.transaction('rw', d.kv, d.xp, async () => {
    const s = await loadState(p, d);
    if (!s.picked.includes(id)) return 0;
    const next: ChallengeState = { ...s, done: { ...s.done } };
    const ref = xpRef(p, id);
    await d.xp.where('ref').equals(ref).delete();
    if (done) {
      next.done[id] = now;
      await d.xp.add({ at: now, amount: CHALLENGE_XP[p.scope], source: 'vyzva', ref });
    } else delete next.done[id];
    await save(p, next, d);
    return done ? CHALLENGE_XP[p.scope] : 0;
  });
}

/**
 * Splní vybrané měřitelné výzvy aktuálního dne a týdne, které dosáhly cíle.
 * Jednou splněná výzva zůstane splněná (pozdější krácení textu ji nevezme).
 * Vrátí id nově splněných výzev (pro oslavu).
 */
export async function syncChallenges(d: YggdrasilDB = defaultDb, now = new Date()): Promise<{ scope: ChallengeScope; id: string }[]> {
  const out: { scope: ChallengeScope; id: string }[] = [];
  for (const scope of ['den', 'tyden'] as const) {
    const p = periodOf(scope, now);
    const stored = (await d.kv.get(kvKey(p)))?.value as ChallengeState | undefined;
    if (!stored?.picked.length) continue;
    const met = newlyMet(stored, await periodMetrics(p, d));
    if (!met.length) continue;
    await d.transaction('rw', d.kv, d.xp, async () => {
      const s = await loadState(p, d);
      const next: ChallengeState = { ...s, done: { ...s.done } };
      for (const id of met) {
        if (next.done[id] || !next.picked.includes(id)) continue;
        next.done[id] = now.getTime();
        const ref = xpRef(p, id);
        if (!(await d.xp.where('ref').equals(ref).count())) {
          await d.xp.add({ at: now.getTime(), amount: CHALLENGE_XP[scope], source: 'vyzva', ref });
        }
        out.push({ scope, id });
      }
      await save(p, next, d);
    });
  }
  return out;
}
