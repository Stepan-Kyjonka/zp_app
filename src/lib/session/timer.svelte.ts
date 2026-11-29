/**
 * Běžící časovač v appce: stav v localStorage (přežije obnovení stránky),
 * tikání, zápis bloků do databáze, zvuk, titulek okna a režim soustředění.
 */
import { ui } from '../settings.svelte';
import type { WorkKind } from '../types';
import { chime, unlockAudio } from './sound';
import { closeCurrentSession, recordBlock } from './store';
import * as T from './timer';

const KEY = 'ygg.timer';

function load(): T.TimerState {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    if (raw && typeof raw === 'object' && ['idle', 'focus', 'break'].includes(raw.phase)) {
      return { ...T.INITIAL, ...raw, marks: Array.isArray(raw.marks) ? raw.marks : [] };
    }
  } catch {
    /* poškozený záznam = začít znovu */
  }
  return { ...T.INITIAL };
}

/** Stav časovače (reaktivní) */
export const timer = $state<{ s: T.TimerState; now: number; focusMode: boolean; lastBlock: T.BlockResult | null; error: string }>({
  s: load(),
  now: Date.now(),
  focusMode: false,
  lastBlock: null,
  error: '',
});

function save(): void {
  localStorage.setItem(KEY, JSON.stringify(timer.s));
}

function set(next: T.TimerState): void {
  timer.s = next;
  save();
  ensureTicking();
}

async function write(block: T.BlockResult | null | undefined): Promise<void> {
  if (!block) return;
  try {
    await recordBlock(block);
    timer.lastBlock = block;
    timer.error = '';
  } catch {
    timer.error = 'Blok se nepodařilo uložit. Zkusím to při dalším kroku.';
  }
}

/** Jeden krok: dopočítat konec bloku nebo pauzy. */
function step(): void {
  timer.now = Date.now();
  const r = T.tick(timer.s, timer.now);
  if (r.state !== timer.s) {
    set(r.state);
    void write(r.block);
    if (r.ended && r.live && ui.sound) chime(r.ended === 'focus' ? 'focus-end' : 'break-end');
  }
  updateTitle();
}

let interval: ReturnType<typeof setInterval> | null = null;

function ensureTicking(): void {
  const active = timer.s.phase !== 'idle';
  if (active && !interval) interval = setInterval(step, 250);
  if (!active && interval) {
    clearInterval(interval);
    interval = null;
  }
}

const BASE_TITLE = 'Yggdrasil';
function updateTitle(): void {
  if (typeof document === 'undefined') return;
  const s = timer.s;
  if (s.phase === 'idle') {
    document.title = BASE_TITLE;
    return;
  }
  const t = T.clockText(T.remainingMs(s, timer.now));
  const label = s.phase === 'break' ? 'Pauza' : s.pausedAt !== undefined ? 'Pozastaveno' : kindLabel(s.kind);
  document.title = `${t} · ${label} – ${BASE_TITLE}`;
}

const KIND_LABEL: Record<WorkKind, string> = {
  psani: 'Psaní',
  korektura: 'Korektura',
  reserse: 'Rešerše',
  planovani: 'Plánování',
  data: 'Data',
};
export const kindLabel = (k: WorkKind): string => KIND_LABEL[k];

// ===== Akce =====

export function startBlock(): void {
  unlockAudio();
  set(T.startFocus(timer.s, Date.now()));
  timer.lastBlock = null;
  step();
}

export function togglePause(): void {
  const now = Date.now();
  if (timer.s.phase !== 'focus') return;
  set(timer.s.pausedAt === undefined ? T.pause(timer.s, now) : T.resume(timer.s, now));
  step();
}

/** Předčasné ukončení bloku: odpracované minuty se započítají, bonus ne. */
export function stopBlock(): void {
  const now = Date.now();
  const block = T.finishFocus(timer.s, now);
  set(T.toIdle(timer.s));
  void write(block);
  timer.focusMode = false;
  step();
}

export function skipBreak(): void {
  set(T.toIdle(timer.s));
  step();
}

export function chooseKind(k: WorkKind): void {
  set(T.setKind(timer.s, k, Date.now()));
}

export function chooseChapter(key: string | undefined): void {
  set({ ...timer.s, chapterKey: key || undefined });
}

export function choosePreset(p: T.PresetId): void {
  if (timer.s.phase === 'focus') return; // délka běžícího bloku se nemění
  set({ ...timer.s, preset: p });
}

export async function endSession(): Promise<void> {
  if (timer.s.phase === 'focus') stopBlock();
  else if (timer.s.phase === 'break') skipBreak();
  await closeCurrentSession();
  timer.lastBlock = null;
}

export function openFocus(): void {
  if (timer.s.phase === 'idle') return;
  timer.focusMode = true;
}
export function closeFocus(): void {
  timer.focusMode = false;
}

// ===== Start, synchronizace mezi okny =====

if (typeof window !== 'undefined') {
  ensureTicking();
  step();
  // Druhé okno appky změnilo časovač → převzít stav (zápis hlídá databáze)
  window.addEventListener('storage', (e) => {
    if (e.key !== KEY) return;
    timer.s = load();
    ensureTicking();
    updateTitle();
  });
  // Po návratu z uspání hned dopočítat
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) step();
  });
}
