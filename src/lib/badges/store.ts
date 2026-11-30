/** XP za odznaky v účetní knize (odkaz `odznak:<id>`, +50 jednou). */
import { db as defaultDb, type YggdrasilDB } from '../db';
import { BADGE_XP } from './logic';

export const BADGE_REF = 'odznak:';
const REF = BADGE_REF;

/** Připíše +50 XP za nově získané odznaky. Vrátí jejich id. */
export async function syncBadgeXp(ids: Iterable<string>, d: YggdrasilDB = defaultDb, now = Date.now()): Promise<string[]> {
  const out: string[] = [];
  await d.transaction('rw', d.xp, async () => {
    for (const id of ids) {
      const ref = REF + id;
      if (await d.xp.where('ref').equals(ref).count()) continue;
      await d.xp.add({ at: now, amount: BADGE_XP, source: 'odznak', ref });
      out.push(id);
    }
  });
  return out;
}
