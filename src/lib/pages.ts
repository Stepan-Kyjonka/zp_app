/**
 * Odhad „stran šablony“ a normostran.
 *
 * strany = znaky / znakůNaStranu + 0,33 × obrázky + 0,3 × tabulky
 * Kalibrace: zadáš skutečný počet stran těla ve Wordu a dopočítá se znakůNaStranu.
 */
import type { DocStats, SectionStats } from './types';

export const NS_CHARS = 1800;
export const FIGURE_PAGES = 0.33;
export const TABLE_PAGES = 0.3;
/** Výchozí hustota textu v šabloně (12 b., řádkování 1,5) – zpřesní kalibrace */
export const DEFAULT_CHARS_PER_PAGE = 1900;

export interface Calibration {
  charsPerPage: number;
  /** Kdy a podle kolika stran se kalibrovalo */
  calibratedAt?: number;
  pages?: number;
}

type Countable = Pick<SectionStats, 'chars' | 'figures' | 'tables'>;

export function normPages(chars: number): number {
  return chars / NS_CHARS;
}

export function templatePages(s: Countable, cal: Calibration): number {
  return s.chars / cal.charsPerPage + s.figures * FIGURE_PAGES + s.tables * TABLE_PAGES;
}

/**
 * Z počtu stran těla ve Wordu spočítá znaky na stranu.
 * Vrací undefined, když zadání nedává smysl (např. méně stran než obrázků).
 */
export function calibrate(body: DocStats['body'], actualPages: number): Calibration | undefined {
  const textPages = actualPages - body.figures * FIGURE_PAGES - body.tables * TABLE_PAGES;
  if (!(actualPages > 0) || textPages <= 0.5 || body.chars <= 0) return undefined;
  const charsPerPage = body.chars / textPages;
  // Rozumné meze: 900–4000 znaků na stranu
  if (charsPerPage < 900 || charsPerPage > 4000) return undefined;
  return { charsPerPage: Math.round(charsPerPage), calibratedAt: Date.now(), pages: actualPages };
}
