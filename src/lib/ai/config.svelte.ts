/**
 * Aktivní konfigurace odhadů AI = ai-config.json + úpravy z Nastavení (kv `aiOverrides`).
 * Úpravy jsou v IndexedDB, takže je pokryje i záloha do JSON.
 */
import { liveQuery } from 'dexie';
import { db, kvSet } from '../db';
import { AI_CONFIG, applyOverrides, type AiConfig, type AiOverrides } from './estimate';

const KEY = 'aiOverrides';

export const aiState = $state<{ overrides: AiOverrides; cfg: AiConfig }>({ overrides: {}, cfg: AI_CONFIG });

liveQuery(() => db.kv.get(KEY)).subscribe({
  next: (row) => {
    const o = (row?.value as AiOverrides | undefined) ?? {};
    aiState.overrides = o;
    aiState.cfg = applyOverrides(AI_CONFIG, o);
  },
  error: () => {
    /* bez úprav platí výchozí konfigurace */
  },
});

export async function saveAiOverrides(o: AiOverrides): Promise<void> {
  await kvSet(KEY, $state.snapshot(o));
}

export async function resetAiOverrides(): Promise<void> {
  await db.kv.delete(KEY);
}
