/**
 * Strom rostoucí během bloku (režim soustředění): 8 fází od klíčku po vzrostlý strom
 * druhu podle práce. Pixelové mapy se zvětšují metodou nejbližšího souseda.
 */
import { SPRITES } from '../forest/sprites';
import type { TreeKind } from '../types';

/** Klíček (fáze 1) */
const SPROUT = ['L.L', '.D.', '.T.'];

export const CANVAS = 32;
export const GROUND_Y = 28;

/** Zmenší / zvětší pixelovou mapu na w × h (nejbližší soused). */
export function resample(rows: string[], w: number, h: number): string[] {
  const sh = rows.length;
  const sw = Math.max(...rows.map((r) => r.length));
  const out: string[] = [];
  for (let y = 0; y < h; y++) {
    const src = rows[Math.min(sh - 1, Math.floor((y * sh) / h))];
    let line = '';
    for (let x = 0; x < w; x++) line += src[Math.min(sw - 1, Math.floor((x * sw) / w))] ?? '.';
    out.push(line);
  }
  return out;
}

/** Pixelová mapa stromu pro fázi 1–8. */
export function stageSprite(kind: TreeKind, stage: number): string[] {
  const st = Math.max(1, Math.min(8, Math.round(stage)));
  if (st === 1) return SPROUT;
  const base = SPRITES[kind];
  const h = base.length;
  const w = Math.max(...base.map((r) => r.length));
  const scale = Math.max(1, Math.floor((GROUND_Y - 4) / h));
  const finalH = h * scale;
  const th = Math.round(3 + ((finalH - 3) * (st - 1)) / 7);
  const tw = Math.max(3, Math.min(CANVAS, Math.round((w * th) / h)));
  return resample(base, tw, th);
}
