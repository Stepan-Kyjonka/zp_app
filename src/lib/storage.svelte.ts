/**
 * Trvalost dat v prohlížeči a připomínka zálohy.
 *
 * Bez „trvalého úložiště“ smí prohlížeč IndexedDB při nedostatku místa smazat.
 * Chrome a Edge žádost vyřídí bez dotazu: nainstalované appce (PWA) nebo
 * často navštěvované stránce ji obvykle povolí. Proto se žádá při startu
 * a znovu po připojení diplomky.
 */
import { liveQuery } from 'dexie';
import { db } from './db';

export const LAST_BACKUP = 'lastBackupAt';

export const storage = $state<{ persisted?: boolean; usage?: number; quota?: number; lastBackup?: number; loaded: boolean }>({
  loaded: false,
});

if (typeof indexedDB !== 'undefined') {
  liveQuery(async () => (await db.kv.get(LAST_BACKUP))?.value as number | undefined).subscribe((v) => {
    storage.lastBackup = v;
    storage.loaded = true;
  });
}

export async function ensurePersistent(): Promise<void> {
  const s = navigator.storage;
  if (!s?.persisted) return;
  try {
    let p = await s.persisted();
    if (!p && s.persist) p = await s.persist();
    storage.persisted = p;
    const e = await s.estimate?.();
    storage.usage = e?.usage;
    storage.quota = e?.quota;
  } catch {
    // Prohlížeč bez podpory: zůstane neznámé, appka funguje dál
  }
}

/** Dny od poslední zálohy (undefined = ještě nikdy) */
export function backupAge(lastBackup: number | undefined, now: Date): number | undefined {
  return lastBackup === undefined ? undefined : Math.floor((now.getTime() - lastBackup) / 86_400_000);
}
