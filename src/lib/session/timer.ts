/**
 * Časovač bloků – čistá logika bez DOM a databáze (testovatelná).
 *
 * Všechno se počítá z časových razítek, ne z odtikaných sekund:
 * časovač tak přežije zavření okna, uspání počítače i obnovení stránky.
 * Když se appka otevře až po konci bloku, blok se dopočítá zpětně
 * (do délky bloku, nikdy víc).
 */
import type { WorkKind } from '../types';

export type TimerPhase = 'idle' | 'focus' | 'break';
export type PresetId = '50/10' | '25/5';

export interface Preset {
  id: PresetId;
  focusMin: number;
  breakMin: number;
  /** XP navíc za dokončený blok (podle návrhu: 50 min +10, 25 min +5) */
  bonusXp: number;
}

export const PRESETS: Record<PresetId, Preset> = {
  '50/10': { id: '50/10', focusMin: 50, breakMin: 10, bonusXp: 10 },
  '25/5': { id: '25/5', focusMin: 25, breakMin: 5, bonusXp: 5 },
};

/** Změna druhu práce během bloku: od které milisekundy soustředění platí */
export interface KindMark {
  kind: WorkKind;
  atMs: number;
}

export interface TimerState {
  phase: TimerPhase;
  preset: PresetId;
  /** Vybraný druh práce (platí pro další blok i pro běžící blok od změny) */
  kind: WorkKind;
  chapterKey?: string;
  /** Začátek aktuální fáze (ms od epochy) */
  startedAt?: number;
  durationMs?: number;
  /** Pozastaveno od (jen ve fázi focus) */
  pausedAt?: number;
  /** Součet pauz v aktuální fázi */
  pausedMs: number;
  /** Druhy práce v aktuálním bloku */
  marks: KindMark[];
}

export const INITIAL: TimerState = { phase: 'idle', preset: '50/10', kind: 'psani', pausedMs: 0, marks: [] };

/** Výsledek jednoho bloku soustředění, jak se zapíše do sezení */
export interface BlockResult {
  /** Jednoznačná identita bloku (začátek) – brání dvojímu zápisu */
  blockId: number;
  startedAt: number;
  endedAt: number;
  minutes: number;
  completed: boolean;
  blockLength: number;
  /** XP navíc, pokud je blok dokončený */
  bonusXp: number;
  kindMinutes: Partial<Record<WorkKind, number>>;
  chapterKey?: string;
}

const MIN = 60_000;

/** Uplynulé soustředění v aktuální fázi bez pauz (omezené délkou fáze). */
export function elapsedMs(s: TimerState, now: number): number {
  if (s.phase === 'idle' || s.startedAt === undefined || s.durationMs === undefined) return 0;
  const until = s.pausedAt ?? now;
  return Math.max(0, Math.min(s.durationMs, until - s.startedAt - s.pausedMs));
}

export function remainingMs(s: TimerState, now: number): number {
  if (s.phase === 'idle' || s.durationMs === undefined) return 0;
  return s.durationMs - elapsedMs(s, now);
}

/** Okamžik, kdy fáze skončila / skončí (bez dalších pauz). */
export function phaseEndsAt(s: TimerState): number {
  return (s.startedAt ?? 0) + (s.durationMs ?? 0) + s.pausedMs;
}

export function isDue(s: TimerState, now: number): boolean {
  return s.phase !== 'idle' && s.pausedAt === undefined && remainingMs(s, now) <= 0;
}

/** 0–1 průběh aktuální fáze */
export function progress(s: TimerState, now: number): number {
  if (s.phase === 'idle' || !s.durationMs) return 0;
  return elapsedMs(s, now) / s.durationMs;
}

/** Fáze stromu v režimu soustředění: 1–8 (krok každých ~6 min u 50min bloku). */
export function treeStage(s: TimerState, now: number): number {
  if (s.phase === 'break') return 8;
  if (s.phase === 'idle') return 1;
  return Math.min(8, 1 + Math.floor(progress(s, now) * 8));
}

export function startFocus(s: TimerState, now: number): TimerState {
  const p = PRESETS[s.preset];
  return {
    ...s,
    phase: 'focus',
    startedAt: now,
    durationMs: p.focusMin * MIN,
    pausedAt: undefined,
    pausedMs: 0,
    marks: [{ kind: s.kind, atMs: 0 }],
  };
}

export function startBreak(s: TimerState, at: number): TimerState {
  return {
    ...s,
    phase: 'break',
    startedAt: at,
    durationMs: PRESETS[s.preset].breakMin * MIN,
    pausedAt: undefined,
    pausedMs: 0,
    marks: [],
  };
}

export function toIdle(s: TimerState): TimerState {
  return { ...s, phase: 'idle', startedAt: undefined, durationMs: undefined, pausedAt: undefined, pausedMs: 0, marks: [] };
}

export function pause(s: TimerState, now: number): TimerState {
  if (s.phase !== 'focus' || s.pausedAt !== undefined) return s;
  return { ...s, pausedAt: now };
}

export function resume(s: TimerState, now: number): TimerState {
  if (s.pausedAt === undefined) return s;
  return { ...s, pausedMs: s.pausedMs + (now - s.pausedAt), pausedAt: undefined };
}

/** Změna druhu práce – v běžícím bloku se od této chvíle počítá nový druh. */
export function setKind(s: TimerState, kind: WorkKind, now: number): TimerState {
  if (s.kind === kind) return s;
  if (s.phase !== 'focus') return { ...s, kind };
  const at = elapsedMs(s, now);
  const marks = s.marks.filter((m) => m.atMs < at);
  marks.push({ kind, atMs: at });
  return { ...s, kind, marks };
}

/** Rozdělí minuty bloku mezi druhy práce podle značek (součet = minutes). */
export function splitMinutes(marks: KindMark[], totalMs: number): Partial<Record<WorkKind, number>> {
  const ms: Partial<Record<WorkKind, number>> = {};
  const sorted = [...marks].sort((a, b) => a.atMs - b.atMs);
  sorted.forEach((m, i) => {
    const end = Math.min(totalMs, sorted[i + 1]?.atMs ?? totalMs);
    const len = Math.max(0, end - Math.min(m.atMs, totalMs));
    if (len > 0) ms[m.kind] = (ms[m.kind] ?? 0) + len;
  });
  // Na celé minuty tak, aby součet seděl (metoda největších zbytků)
  const minutes = Math.floor(totalMs / MIN);
  const entries = Object.entries(ms) as [WorkKind, number][];
  const out: Partial<Record<WorkKind, number>> = {};
  let used = 0;
  for (const [k, v] of entries) {
    out[k] = Math.floor(v / MIN);
    used += out[k]!;
  }
  entries
    .sort((a, b) => (b[1] % MIN) - (a[1] % MIN))
    .slice(0, Math.max(0, minutes - used))
    .forEach(([k]) => (out[k] = out[k]! + 1));
  for (const k of Object.keys(out) as WorkKind[]) if (!out[k]) delete out[k];
  return out;
}

/** Uzavře blok soustředění a vrátí, co se má zapsat. */
export function finishFocus(s: TimerState, now: number): BlockResult | null {
  if (s.phase !== 'focus' || s.startedAt === undefined || s.durationMs === undefined) return null;
  const el = elapsedMs(s, now);
  const completed = el >= s.durationMs;
  const minutes = Math.floor(el / MIN);
  if (minutes < 1) return null;
  return {
    blockId: s.startedAt,
    startedAt: s.startedAt,
    endedAt: completed ? phaseEndsAt(s) : (s.pausedAt ?? now),
    minutes,
    completed,
    blockLength: PRESETS[s.preset].focusMin,
    bonusXp: completed ? PRESETS[s.preset].bonusXp : 0,
    kindMinutes: splitMinutes(s.marks, minutes * MIN),
    chapterKey: s.chapterKey,
  };
}

export interface TickResult {
  state: TimerState;
  /** Dokončený blok k zápisu */
  block?: BlockResult;
  /** Co právě skončilo (pro zvuk a upozornění) */
  ended?: 'focus' | 'break';
  /** Skončilo to teď (true), nebo se to dopočítalo zpětně po návratu (false) */
  live: boolean;
}

/** Jak dlouho po konci fáze ještě hrát zvuk (jinak jde o dopočet po návratu) */
const LIVE_WINDOW_MS = 10_000;

/**
 * Posune časovač na „teď“: dokončí blok, spustí pauzu, ukončí pauzu.
 * Zvládne i víc kroků najednou (appka byla zavřená přes blok i pauzu).
 */
export function tick(s: TimerState, now: number): TickResult {
  if (!isDue(s, now)) return { state: s, live: false };
  const endAt = phaseEndsAt(s);
  const live = now - endAt < LIVE_WINDOW_MS;
  if (s.phase === 'focus') {
    const block = finishFocus(s, now) ?? undefined;
    const brk = startBreak(s, endAt);
    if (!isDue(brk, now)) return { state: brk, block, ended: 'focus', live };
    // Zavřeno přes blok i pauzu: rovnou do klidu
    return { state: toIdle(brk), block, ended: 'break', live: now - phaseEndsAt(brk) < LIVE_WINDOW_MS };
  }
  return { state: toIdle(s), ended: 'break', live };
}

/** mm:ss (nebo h:mm:ss) */
export function clockText(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const sec = total % 60;
  const mm = String(m).padStart(2, '0');
  const ss = String(sec).padStart(2, '0');
  return h ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

/** „1 h 40 min“, „35 min“ */
export function durationText(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = Math.round(minutes % 60);
  if (!h) return `${m} min`;
  return m ? `${h} h ${m} min` : `${h} h`;
}

/** Druh práce, kterému patří nejvíc minut (při shodě dřívější v pořadí palety). */
export function dominantKind(km: Partial<Record<WorkKind, number>>, fallback: WorkKind): WorkKind {
  let best: WorkKind = fallback;
  let max = 0;
  for (const k of ['psani', 'korektura', 'reserse', 'planovani', 'data'] as WorkKind[]) {
    if ((km[k] ?? 0) > max) {
      max = km[k]!;
      best = k;
    }
  }
  return best;
}

export function addKindMinutes(
  a: Partial<Record<WorkKind, number>>,
  b: Partial<Record<WorkKind, number>>,
): Partial<Record<WorkKind, number>> {
  const out = { ...a };
  for (const [k, v] of Object.entries(b) as [WorkKind, number][]) out[k] = (out[k] ?? 0) + v;
  return out;
}

/** Sezení = souvislé posezení. Po delší přestávce nebo přes půlnoc začne nové. */
export const SESSION_GAP_MS = 2 * 60 * MIN;

export function continuesSession(lastEndedAt: number | undefined, blockStart: number): boolean {
  if (lastEndedAt === undefined) return false;
  const a = new Date(lastEndedAt);
  const b = new Date(blockStart);
  const sameDay = a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
  return sameDay && blockStart - lastEndedAt <= SESSION_GAP_MS;
}
