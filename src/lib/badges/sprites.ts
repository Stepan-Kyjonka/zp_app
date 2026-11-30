/**
 * Pixelové medailony odznaků – vlastní kresba jako textové mapy 7 × 7
 * uvnitř kulatého rámu 13 × 13 (barva rámu podle stupně: bronz, stříbro, zlato).
 */
import type { Tier } from './logic';

export const BADGE_PX = 13;

const ICONS: Record<string, string[]> = {
  'prvni-koren': ['...G...', '..GGG..', '...G.G.', '...G...', '..BBB..', '.B.B.B.', 'B..B..B'],
  'ranni-ptace': ['.......', '.Y.Y.Y.', '..YYY..', 'YYYYYYY', 'OOOOOOO', '.......', '.O.O.O.'],
  'nocni-sova': ['..WWW..', '.WW....', 'WW...Y.', 'WW.....', 'WW..Y..', '.WW....', '..WWW..'],
  maratonec: ['WWWWWWW', '.W...W.', '..W.W..', '...Y...', '..WYW..', '.WYYYW.', 'WWWWWWW'],
  'hodiny-25': ['.BBBBB.', 'B.....B', 'B.OOO.B', 'B.O.O.B', 'B.OOO.B', 'B.....B', '.BBBBB.'],
  'hodiny-50': ['.BBBBB.', 'B.OOO.B', 'BO...OB', 'BO.Y.OB', 'BO...OB', 'B.OOO.B', '.BBBBB.'],
  'hodiny-100': ['.YYYYY.', 'YBBBBBY', 'YBOOOBY', 'YBOYOBY', 'YBOOOBY', 'YBBBBBY', '.YYYYY.'],
  'slova-10k': ['......W', '.....WW', '....WW.', '...WW..', '..WW...', '.KW....', 'K......'],
  'prvni-haj': ['...G...', '..GGG..', '.GGGGG.', '..GGG..', '.GGGGG.', '...B...', '...B...'],
  'hugin-munin': ['...KK..', '..KKKY.', '.KKKK..', 'KKKKK..', '.KKK...', '..K.K..', '.......'],
  korektor: ['......U', '.....UU', 'U...UU.', 'UU.UU..', '.UUU...', '..U....', '.......'],
  vcas: ['.K...K.', 'RRRRRRR', 'W.....W', 'W....GW', 'WG..G.W', 'W.GG..W', 'WWWWWWW'],
  'vlastni-koreny': ['..GGG..', '...B...', '..BBB..', '.B.B.B.', 'B..B..B', '.B.B.B.', 'B...B..'],
  'lehka-stopa': ['....GG.', '..GGGG.', '.GGGGG.', '.GGGG..', '.GGG...', '.G.....', 'G......'],
  kalliope: ['Y.....Y', 'Y.....Y', '.Y...Y.', '.YWWWY.', '.YWWWY.', '..YYY..', '...Y...'],
  'cisty-pramen': ['...U...', '..UUU..', '.UUUUU.', '.UUWUU.', 'UUUUWUU', '.UUUUU.', '..UUU..'],
  yggdrasil: ['..YYY..', '.YGGGY.', 'GGGGGGG', '.GGGGG.', '...B...', '..BBB..', '.B.B.B.'],
};

const COLORS: Record<string, string> = {
  G: '#9ad07a',
  B: '#c08a5a',
  Y: '#f4d871',
  O: '#f08a3a',
  W: '#f4f1e6',
  K: '#121812',
  U: '#6fb3ea',
  R: '#e0533c',
};

/** Rám: [tmavý okraj, světlý odlesk] */
const RIM: Record<Tier, [string, string]> = {
  bronz: ['#8a5226', '#d9954f'],
  stribro: ['#7d8a91', '#d6dee2'],
  zlato: ['#a87a12', '#f4d871'],
};
const INNER = '#2f5a31';
const INNER_HI = '#3b6b3d';

/** Pixel patří do kruhu o poloměru r se středem v (6, 6) */
const inCircle = (x: number, y: number, r: number) => (x - 6) ** 2 + (y - 6) ** 2 <= r * r + 0.5;

function gray(hex: string): string {
  const n = parseInt(hex.slice(1), 16);
  const v = Math.round(((n >> 16) & 255) * 0.3 + ((n >> 8) & 255) * 0.59 + (n & 255) * 0.11);
  return `rgb(${v},${v},${v})`;
}

/** Vykreslí medailon odznaku do kontextu 13 × 13. Nezískaný je šedý. */
export function drawBadge(ctx: CanvasRenderingContext2D, id: string, tier: Tier, earned: boolean): void {
  ctx.clearRect(0, 0, BADGE_PX, BADGE_PX);
  const c = (hex: string) => (earned ? hex : gray(hex));
  const [rimDark, rimLight] = RIM[tier];
  for (let y = 0; y < BADGE_PX; y++) {
    for (let x = 0; x < BADGE_PX; x++) {
      if (!inCircle(x, y, 6.2)) continue;
      let col: string;
      if (!inCircle(x, y, 5)) col = x + y < 12 ? rimLight : rimDark;
      else col = x + y < 9 ? INNER_HI : INNER;
      ctx.fillStyle = c(col);
      ctx.fillRect(x, y, 1, 1);
    }
  }
  const icon = ICONS[id];
  if (!icon) return;
  icon.forEach((row, ry) => {
    for (let rx = 0; rx < row.length; rx++) {
      const col = COLORS[row[rx]];
      if (!col) continue;
      ctx.fillStyle = c(col);
      ctx.fillRect(3 + rx, 3 + ry, 1, 1);
    }
  });
}

export const hasIcon = (id: string) => id in ICONS;
