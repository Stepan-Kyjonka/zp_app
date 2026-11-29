/**
 * Vlastní pixel art – sprity jako textové mapy (žádné převzaté assety).
 * Znaky: D/L = koruna tmavá/světlá (barva podle ročního období),
 * T = kmen, W = bílá kůra, K = černá, ostatní viz FIXED.
 */
import type { Season } from '../time';
import type { TreeKind } from '../types';

export type SpriteKind = TreeKind | 'veverka' | 'sova' | 'jelen' | 'havran' | 'liska' | 'medved' | 'orel';

export const SPRITES: Record<SpriteKind, string[]> = {
  smrk: [
    '....D....',
    '...DLD...',
    '..DDLDD..',
    '...DDD...',
    '..DDLDD..',
    '.DDLDDDD.',
    '...DDD...',
    '..DDDLD..',
    '.DDDDLDD.',
    'DDDLDDDDD',
    '....T....',
    '....T....',
  ],
  dub: [
    '...DDDDD...',
    '..DDLLDDDD.',
    '.DDLLDDDLDD',
    'DDDLDDDDLLD',
    'DDDDDDLDDDD',
    '.DDLDDDDDD.',
    '..DDDDLDD..',
    '....TTT....',
    '....TT.....',
    '....TT.....',
    '...TTTT....',
  ],
  briza: [
    '..DDDD..',
    '.DDLDDD.',
    'DDDDDLDD',
    '.DLDDDD.',
    '..DWDD..',
    '...W....',
    '...K....',
    '...W....',
    '...W....',
    '...K....',
    '...W....',
  ],
  jerab: [
    '..DDDDD..',
    '.DDLDDDD.',
    'DDDDDLDDD',
    'DLDDDDDLD',
    '.DDDLDDD.',
    '...DTD...',
    '....T....',
    '....T....',
    '...TTT...',
  ],
  // Kapradí: vějíř listů z jednoho místa
  kaprad: [
    'L.....L',
    'DL...LD',
    '.DL.LD.',
    'D.DLD.D',
    '.DDLDD.',
    '..DLD..',
  ],
  veverka: [
    '.OO....',
    'OOO..o.',
    'OO..ooO',
    'O...oOO',
    '.O.OOO.',
    '..OOOo.',
  ],
  sova: ['B...B', 'BBBBB', 'BYBYB', 'BBnBB', 'bBBBb', '.bbb.'],
  jelen: [
    'A.A........',
    '.AA........',
    '..HH.......',
    '..HHH......',
    '...HHHHHHH.',
    '...HHHHHHH.',
    '...H.H.H.H.',
    '...H.H.H.H.',
  ],
  havran: ['..KK...', '.KKKKy.', 'KKKKK..', '.KKKK..', '..K.K..'],
  // Liška z boku (hlavou doleva), ocas s bílou špičkou
  liska: [
    '.F.F.......',
    '.FFF.......',
    'KFwF....FF.',
    '..FFFFFFFFw',
    '..FFFFFFF..',
    '..K.K..K.K.',
  ],
  medved: [
    '.mM........',
    'MMMM..MMMM.',
    'KMMMMMMMMMM',
    '.MMMMMMMMMM',
    '.MMMMMMMMMM',
    '.MM..M..MM.',
  ],
  // Orel s roztaženými křídly (pohled zepředu)
  orel: ['....Wy...', 'EE.EWE.EE', 'EEEEEEEEE', '..EEEEE..', '...y.y...'],
};

export const FIXED: Record<string, string> = {
  T: '#5a3b22', W: '#efeee6', K: '#2a2a2a', O: '#c46a2c', o: '#e8a060',
  B: '#7a5a3a', b: '#5a4028', Y: '#f4d03a', n: '#e0a040', A: '#c49a6c', H: '#a0643a', y: '#e0b23a',
  F: '#d2691e', w: '#f4efe4', M: '#5c3d26', m: '#7a5236', E: '#4a3a2a',
};
export const SNOW = '#f4f7fb';

/** Barvy korun podle ročního období: [tmavá, světlá] */
export const CANOPY: Record<Season, Record<TreeKind, [string, string]>> = {
  jaro: { smrk: ['#2f6b3a', '#5f9c5c'], dub: ['#5ea548', '#9ad07a'], briza: ['#86c25a', '#c4e59a'], jerab: ['#4f9a4a', '#f4f1e6'], kaprad: ['#6fb25a', '#a6d98b'] },
  leto: { smrk: ['#245a30', '#4f8a4e'], dub: ['#3f8a3a', '#6fb25a'], briza: ['#5ea548', '#9ad07a'], jerab: ['#3f8a3a', '#d23c2c'], kaprad: ['#4f9a4a', '#86c25a'] },
  podzim: { smrk: ['#245a30', '#4f8a4e'], dub: ['#b5622c', '#e09a4a'], briza: ['#e0b23a', '#f4d871'], jerab: ['#b5402c', '#e0533c'], kaprad: ['#a8763a', '#d4a259'] },
  zima: { smrk: ['#1f4a2c', '#3f7448'], dub: ['#6b4a32', '#8a6446'], briza: ['#8a7a66', '#a8987e'], jerab: ['#6b4a32', '#c4352a'], kaprad: ['#7a6a52', '#9a8a6a'] },
};

export function canopyColors(kind: SpriteKind, season: Season): Record<string, string> {
  const c = (CANOPY[season] as Record<string, [string, string]>)[kind];
  return c ? { D: c[0], L: c[1] } : {};
}

type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

/**
 * Vykreslí sprite po pixelech. `sway` posune horní část koruny (vítr),
 * `snow` přidá sníh na horní hrany koruny.
 */
export function drawSprite(
  ctx: Ctx,
  rows: string[],
  x: number,
  y: number,
  colors: Record<string, string>,
  sway = 0,
  snow = false,
): void {
  const h = rows.length;
  rows.forEach((row, ry) => {
    const off = ry < h * 0.55 ? sway : 0;
    for (let rx = 0; rx < row.length; rx++) {
      const ch = row[rx];
      if (ch === '.') continue;
      let col = colors[ch] ?? FIXED[ch];
      if (!col) continue;
      if (snow && (ch === 'D' || ch === 'L') && (ry === 0 || rows[ry - 1][rx] === '.')) col = SNOW;
      ctx.fillStyle = col;
      ctx.fillRect(x + rx + off, y + ry, 1, 1);
    }
  });
}
