/**
 * Odznaky pro celou appku: co podmínky splňují teď + co už má XP v účetní knize.
 * Jednou získaný odznak zůstává (i kdyby se data později změnila).
 */
import { liveQuery } from 'dexie';
import { aiState } from '../ai/config.svelte';
import { estimateLog } from '../ai/estimate';
import { db as defaultDb } from '../db';
import { overview } from '../overview.svelte';
import { clock } from '../settings.svelte';
import type { AiLog } from '../types';
import { BADGES, earnedBadges, revisedFromXp } from './logic';
import { BADGE_REF as REF } from './store';

const ai = $state<{ logs: AiLog[]; loaded: boolean }>({ logs: [], loaded: false });
if (typeof indexedDB !== 'undefined') {
  liveQuery(() => defaultDb.aiLogs.toArray()).subscribe((v) => {
    ai.logs = v ?? [];
    ai.loaded = true;
  });
}

class BadgeState {
  /** Všechna data načtená – teprve pak má smysl odznaky udělovat */
  ready = $derived(overview.allLoaded && ai.loaded);
  /** Odznaky, jejichž podmínka platí teď */
  current = $derived(
    earnedBadges({
      now: clock.now,
      sessions: overview.sessions,
      aiLogs: ai.logs,
      rows: overview.rows,
      missions: overview.missions,
      words: overview.words,
      references: overview.references,
      revisedTotal: revisedFromXp(overview.xpEvents),
      submitted: overview.submitted,
      co2: (l) => estimateLog(l, aiState.cfg, aiState.overrides.grid ?? 'provider', aiState.overrides.customGPerKwh).gCo2.mid,
    }),
  );
  /** id → kdy byl odznak získán (z XP) */
  awarded = $derived(
    new Map(overview.xpEvents.filter((e) => e.ref?.startsWith(REF)).map((e) => [e.ref!.slice(REF.length), e.at] as const)),
  );
  list = $derived(BADGES.map((b) => ({ ...b, earned: this.awarded.has(b.id) || this.current.has(b.id), at: this.awarded.get(b.id) })));
  count = $derived(this.list.filter((b) => b.earned).length);
}

export const badges = new BadgeState();
