/**
 * Nastavení vzhledu (lokálně v localStorage – čte se synchronně při startu,
 * takže nebliká špatný režim). Doménová data jsou v IndexedDB.
 */
import { isDarkPhase, phaseOf, seasonOf, type Phase, type Season } from './time';

export interface UiSettings {
  phase: Phase | 'auto';
  season: Season | 'auto';
  /** Úsporný vzhled: bez backdrop-filter */
  lite: boolean;
  /** Animace (respektuje i prefers-reduced-motion) */
  motion: boolean;
  sound: boolean;
}

const KEY = 'ygg.ui';
const DEFAULTS: UiSettings = { phase: 'auto', season: 'auto', lite: false, motion: true, sound: true };

function load(): UiSettings {
  try {
    return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') };
  } catch {
    return { ...DEFAULTS };
  }
}

export const ui = $state<UiSettings>(load());

/** Reaktivní „teď“ – aktualizuje se každou minutu kvůli denní době. */
export const clock = $state({ now: new Date() });
setInterval(() => (clock.now = new Date()), 60_000);

const reduceMQ = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
export const env = $state({ reducedMotion: reduceMQ?.matches ?? false });
reduceMQ?.addEventListener('change', (e) => (env.reducedMotion = e.matches));

export function currentPhase(): Phase {
  return ui.phase === 'auto' ? phaseOf(clock.now) : ui.phase;
}
export function currentSeason(): Season {
  return ui.season === 'auto' ? seasonOf(clock.now) : ui.season;
}
export function motionOn(): boolean {
  return ui.motion && !env.reducedMotion;
}

/** Uloží nastavení a promítne režim do <html data-*>. */
export function applyUi(): void {
  localStorage.setItem(KEY, JSON.stringify(ui));
  const root = document.documentElement;
  root.dataset.mode = isDarkPhase(currentPhase()) ? 'dark' : 'light';
  root.dataset.lite = String(ui.lite);
}
