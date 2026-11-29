/**
 * Denní doba a roční období podle reálného času.
 * Čisté funkce (bez DOM), aby šly testovat.
 */

export type Phase = 'rano' | 'den' | 'soumrak' | 'noc';
export type Season = 'jaro' | 'leto' | 'podzim' | 'zima';

export const PHASE_LABEL: Record<Phase, string> = {
  rano: 'Ráno',
  den: 'Den',
  soumrak: 'Soumrak',
  noc: 'Noc',
};

export const SEASON_LABEL: Record<Season, string> = {
  jaro: 'Jaro',
  leto: 'Léto',
  podzim: 'Podzim',
  zima: 'Zima',
};

/** Ráno 5–9, den 9–17, soumrak 17–20, noc 20–5. */
export function phaseOf(date: Date): Phase {
  const h = date.getHours();
  if (h >= 5 && h < 9) return 'rano';
  if (h >= 9 && h < 17) return 'den';
  if (h >= 17 && h < 20) return 'soumrak';
  return 'noc';
}

/** Meteorologická období: zima = prosinec–únor atd. */
export function seasonOf(date: Date): Season {
  const m = date.getMonth(); // 0 = leden
  if (m === 11 || m <= 1) return 'zima';
  if (m <= 4) return 'jaro';
  if (m <= 7) return 'leto';
  return 'podzim';
}

/** Tmavý vzhled rozhraní večer a v noci. */
export function isDarkPhase(p: Phase): boolean {
  return p === 'noc' || p === 'soumrak';
}

/** Lokální datum jako klíč YYYY-MM-DD (bez posunu do UTC). */
export function dayKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** Počet celých kalendářních dní mezi dvěma daty (b − a). */
export function daysBetween(a: Date, b: Date): number {
  const ua = Date.UTC(a.getFullYear(), a.getMonth(), a.getDate());
  const ub = Date.UTC(b.getFullYear(), b.getMonth(), b.getDate());
  return Math.round((ub - ua) / 86_400_000);
}

/** České formátování čísel (desetinná čárka, mezera mezi tisíci). */
export const fmt = new Intl.NumberFormat('cs-CZ', { maximumFractionDigits: 1 });
export const fmtDate = new Intl.DateTimeFormat('cs-CZ', { day: 'numeric', month: 'numeric', year: 'numeric' });

/** České tvary podle čísla: plural(1,'obrázek','obrázky','obrázků') */
export function plural(n: number, one: string, few: string, many: string): string {
  const abs = Math.abs(n);
  if (!Number.isInteger(abs)) return few; // 2,5 strany
  if (abs === 1) return one;
  if (abs >= 2 && abs <= 4) return few;
  return many;
}
