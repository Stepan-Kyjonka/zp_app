/**
 * Úrovně podle schváleného návrhu (Fáze 1).
 * Yggdrasil se neodemyká za XP, jen odevzdáním práce.
 */
export interface Level {
  name: string;
  minXp: number;
  unlocks: string;
}

export const LEVELS: Level[] = [
  { name: 'Semínko', minXp: 0, unlocks: 'les, smrk (psaní), průvodce Ratatoskr' },
  { name: 'Klíček', minXp: 500, unlocks: 'dub (rešerše), denní výzvy' },
  { name: 'Stromek', minXp: 1500, unlocks: 'bříza (korektura), zvuky lesa' },
  { name: 'Strom', minXp: 3500, unlocks: 'jeřáb (data), týdenní výzvy' },
  { name: 'Háj', minXp: 6500, unlocks: 'potok, vzácný zlatý strom' },
  { name: 'Les', minXp: 10500, unlocks: 'mlha a světlušky celý rok' },
  { name: 'Prales', minXp: 15500, unlocks: 'starý les s velikány' },
];

export const FINAL_LEVEL = 'Yggdrasil';

export interface LevelInfo {
  level: Level;
  next?: Level;
  /** Podíl cesty k další úrovni 0–1 */
  toNext: number;
}

export function levelFor(xp: number, submitted = false): LevelInfo {
  if (submitted) return { level: { name: FINAL_LEVEL, minXp: xp, unlocks: 'světový strom, orel na vrcholu' }, toNext: 1 };
  let i = 0;
  while (i + 1 < LEVELS.length && xp >= LEVELS[i + 1].minXp) i++;
  const level = LEVELS[i];
  const next = LEVELS[i + 1];
  const toNext = next ? (xp - level.minXp) / (next.minXp - level.minXp) : 1;
  return { level, next, toNext: Math.max(0, Math.min(1, toNext)) };
}
