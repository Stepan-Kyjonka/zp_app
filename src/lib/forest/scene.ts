/**
 * Renderer pixelového lesa. Kreslí do malého plátna (1 px = 1 herní pixel),
 * CSS ho zvětší celočíselně s `image-rendering: pixelated`.
 */
import type { Phase, Season } from '../time';
import type { TreeKind } from '../types';
import { SPRITES, canopyColors, drawSprite } from './sprites';

export interface GroveState {
  key: string;
  name: string;
  /** Naplnění háje: strany / minimum kapitoly (0 … 1,35) */
  fill: number;
  kinds: TreeKind[];
}

export interface SceneState {
  phase: Phase;
  season: Season;
  groves: GroveState[];
  /** Celkový progress 0–1 (velikost světového stromu) */
  progress: number;
  tick: number;
  motion: boolean;
  extras: { owl?: boolean; fireflies?: boolean };
}

export interface SceneResult {
  /** Pozice popisků hájů v % šířky */
  labels: { x: number; name: string }[];
  /** Výška horizontu v % výšky plátna */
  groundPct: number;
  ground: string;
}

interface Sky { top: string; bot: string; hill1: string; hill2: string; ground: string; tint: string | null; mist: number }

const SKY: Record<Phase, Sky> = {
  rano: { top: '#f6d6a8', bot: '#cfe0e6', hill1: '#9fb7a4', hill2: '#6f9476', ground: '#4f7a43', tint: null, mist: 0.55 },
  den: { top: '#8fc3e8', bot: '#d9eef5', hill1: '#86ad8a', hill2: '#5b8a5e', ground: '#4a7a3c', tint: null, mist: 0.15 },
  soumrak: { top: '#5b4b7a', bot: '#f0a868', hill1: '#6c6a7e', hill2: '#4d5a55', ground: '#3d5a35', tint: 'rgba(255,120,60,.10)', mist: 0.3 },
  noc: { top: '#0b1630', bot: '#22345a', hill1: '#1d2b3e', hill2: '#17242e', ground: '#1d3324', tint: 'rgba(10,20,60,.42)', mist: 0.2 },
};

/** Bayerova matice 4×4 pro pixelové přechody */
const BAYER = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5],
];

/** Deterministický generátor – stejný les při každém snímku */
export function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function hex2rgb(h: string): [number, number, number] {
  const n = parseInt(h.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function shade(hex: string, amt: number): string {
  const c = hex2rgb(hex).map((v) => Math.max(0, Math.min(255, v + amt)));
  return `rgb(${c.join(',')})`;
}

type Ctx = CanvasRenderingContext2D;

function ditherGradient(ctx: Ctx, x0: number, y0: number, w: number, h: number, c1: string, c2: string, steps = 7): void {
  const a = hex2rgb(c1);
  const b = hex2rgb(c2);
  // Předpočítané barvy kroků (rychlejší než skládat řetězec pro každý pixel)
  const cols = Array.from({ length: steps + 1 }, (_, k) => {
    const t = k / steps;
    return `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * t)).join(',')})`;
  });
  for (let y = 0; y < h; y++) {
    const t = (y / Math.max(1, h - 1)) * steps;
    const base = Math.floor(t);
    const frac = t - base;
    // Souvislé úseky stejné barvy kreslíme jedním obdélníkem
    let runStart = 0;
    let runCol = '';
    for (let x = 0; x <= w; x++) {
      const k = x < w ? Math.min(frac * 16 > BAYER[y & 3][x & 3] ? base + 1 : base, steps) : -1;
      const col = k >= 0 ? cols[k] : '';
      if (col !== runCol) {
        if (runCol) {
          ctx.fillStyle = runCol;
          ctx.fillRect(x0 + runStart, y0 + y, x - runStart, 1);
        }
        runCol = col;
        runStart = x;
      }
    }
  }
}

function drawWorldTree(ctx: Ctx, x: number, base: number, p: number, S: Season, unit: number): void {
  const H = Math.round(unit * (0.55 + 0.45 * p));
  const trunkW = Math.max(4, Math.round(H / 9));
  const trunkH = Math.round(H * 0.55);
  ctx.fillStyle = '#4a3020';
  ctx.fillRect(x - (trunkW >> 1), base - trunkH, trunkW, trunkH);
  ctx.fillStyle = '#6b4a32';
  ctx.fillRect(x - (trunkW >> 1) + 1, base - trunkH, 1, trunkH);
  ctx.fillStyle = '#4a3020';
  for (let i = 1; i <= 4; i++) {
    ctx.fillRect(x - (trunkW >> 1) - i, base - 2 + (i >> 1), 1, 1);
    ctx.fillRect(x + (trunkW >> 1) + i - 1, base - 2 + (i >> 1), 1, 1);
  }
  const c =
    S === 'podzim' ? ['#7a8a2c', '#c49a3a', '#e0b84a']
    : S === 'zima' ? ['#2f5a3a', '#4f7a58', '#f4f7fb']
    : S === 'jaro' ? ['#3f8a3a', '#6fb25a', '#e9f5d0']
    : ['#2f6b2f', '#4f9a4a', '#86c25a'];
  const blobs: [number, number, number][] = [
    [0, -H * 0.62, H * 0.3],
    [-H * 0.25, -H * 0.5, H * 0.22],
    [H * 0.25, -H * 0.5, H * 0.22],
    [-H * 0.12, -H * 0.8, H * 0.2],
    [H * 0.14, -H * 0.78, H * 0.2],
  ];
  for (const [bx, by, rf] of blobs) {
    const r = Math.round(rf);
    for (let yy = -r; yy <= r; yy++) {
      for (let xx = -r; xx <= r; xx++) {
        const d = xx * xx + yy * yy;
        if (d > r * r) continue;
        const px = Math.round(x + bx + xx);
        const py = Math.round(base + by + yy);
        const bay = BAYER[py & 3][px & 3];
        if (d > r * r * 0.82 && bay > 10) continue; // roztřepený okraj
        const light = xx + yy * 1.3 < -r * 0.4;
        ctx.fillStyle = light && bay > 6 ? c[1] : c[0];
        ctx.fillRect(px, py, 1, 1);
        if (S === 'zima' && yy < -r * 0.6 && bay > 5) { ctx.fillStyle = c[2]; ctx.fillRect(px, py, 1, 1); }
        if (S === 'jaro' && bay === 15 && d < r * r * 0.7) { ctx.fillStyle = c[2]; ctx.fillRect(px, py, 1, 1); }
      }
    }
  }
}

/** Vykreslí celou scénu. W×H je rozměr v herních pixelech. */
export function drawScene(ctx: Ctx, W: number, H: number, s: SceneState): SceneResult {
  const P = SKY[s.phase];
  const S = s.season;
  const groundY = Math.round(H * 0.6);
  const t = s.motion ? s.tick : 0;
  ctx.imageSmoothingEnabled = false;

  ditherGradient(ctx, 0, 0, W, groundY, P.top, P.bot, 7);

  // Hvězdy
  if (s.phase === 'noc') {
    const r = rng(3);
    ctx.fillStyle = '#e8eefc';
    for (let i = 0; i < W * 0.25; i++) {
      const x = (r() * W) | 0;
      const y = (r() * groundY * 0.8) | 0;
      if ((i + t) % 9 !== 0) ctx.fillRect(x, y, 1, 1);
    }
  }

  // Slunce / měsíc
  const ph = s.phase;
  const sx = ph === 'rano' ? W * 0.18 : ph === 'den' ? W * 0.75 : ph === 'soumrak' ? W * 0.85 : W * 0.2;
  const sy = ph === 'den' ? 22 : ph === 'noc' ? 24 : groundY - 26;
  ctx.fillStyle = ph === 'noc' ? '#e8ecf4' : ph === 'soumrak' ? '#f7a35c' : '#fff1c2';
  for (let y = -6; y <= 6; y++) {
    for (let x = -6; x <= 6; x++) {
      if (x * x + y * y > 36) continue;
      if (ph === 'noc' && (x + 2) * (x + 2) + (y - 1) * (y - 1) <= 25) continue; // srpek
      ctx.fillRect((sx + x) | 0, (sy + y) | 0, 1, 1);
    }
  }

  // Kopce
  for (let x = 0; x < W; x++) {
    const h1 = Math.round(groundY - 18 - 8 * Math.sin(x / 23) - 5 * Math.sin(x / 9 + 1));
    ctx.fillStyle = P.hill1;
    ctx.fillRect(x, h1, 1, groundY - h1);
    const h2 = Math.round(groundY - 8 - 6 * Math.sin(x / 31 + 2) - 3 * Math.sin(x / 7));
    ctx.fillStyle = P.hill2;
    ctx.fillRect(x, h2, 1, groundY - h2);
  }

  // Zem (v zimě sníh)
  const winter = S === 'zima';
  const g = winter ? (ph === 'noc' ? '#5a6a80' : '#e6edf2') : P.ground;
  const g2 = winter ? (ph === 'noc' ? '#4a5870' : '#d2dde6') : shade(P.ground, -18);
  ctx.fillStyle = g;
  ctx.fillRect(0, groundY, W, H - groundY);
  const rg = rng(11);
  ctx.fillStyle = g2;
  for (let i = 0; i < W * (H - groundY) * 0.06; i++) {
    ctx.fillRect((rg() * W) | 0, groundY + ((rg() * (H - groundY)) | 0), 1, 1);
  }

  // Háje kolem světového stromu
  const cx = Math.round(W / 2);
  const n = s.groves.length;
  const labels: SceneResult['labels'] = [];
  const left = Math.ceil(n / 2);
  const right = n - left;
  // Rozestup hájů v pásu o šířce 34 % plátna (jeden háj = střed pásu)
  const slot = (j: number, count: number) => (count <= 1 ? 0.17 : (j * 0.34) / (count - 1));
  s.groves.forEach((gr, i) => {
    // levá polovina hájů vlevo od světového stromu, pravá vpravo
    const frac = i < left ? 0.06 + slot(i, left) : 0.6 + slot(i - left, right);
    const gx = Math.round(W * frac);
    const fill = Math.min(gr.fill, 1.35);
    const count = Math.round(fill * 9);
    const rr = rng(100 + i);
    const spread = Math.min(46, W * 0.12);
    const trees = Array.from({ length: count }, (_, k) => ({
      kind: gr.kinds[k % gr.kinds.length],
      dx: Math.round((rr() - 0.5) * spread),
      dy: Math.round(rr() * 14),
    })).sort((a, b) => a.dy - b.dy);
    trees.forEach((tr, k) => {
      const sp = SPRITES[tr.kind];
      const sway = s.motion && (t + k + i) % 4 === 0 ? 1 : 0;
      drawSprite(ctx, sp, gx + tr.dx - (sp[0].length >> 1), groundY + 4 + tr.dy - sp.length, canopyColors(tr.kind, S), sway, winter);
    });
    if (count === 0) {
      // prázdný háj: jen kopeček hlíny se semínkem
      ctx.fillStyle = shade(winter ? '#c8d2da' : P.ground, -25);
      ctx.fillRect(gx - 3, groundY + 10, 7, 2);
      ctx.fillStyle = '#7a5a3a';
      ctx.fillRect(gx, groundY + 8, 1, 3);
    }
    labels.push({ x: (gx / W) * 100, name: gr.name });
  });

  // Světový strom Yggdrasil + Ratatoskr
  const unit = Math.min(70, Math.round(groundY * 0.95));
  drawWorldTree(ctx, cx, groundY + 16, s.progress, S, unit);
  drawSprite(ctx, SPRITES.veverka, cx + 9, groundY + 10, {});
  if (s.extras.owl && ph === 'noc') drawSprite(ctx, SPRITES.sova, cx - 15, groundY - Math.round(unit * 0.45), {});

  // Mlha
  if (P.mist > 0) {
    ctx.fillStyle = `rgba(235,240,240,${P.mist * 0.5})`;
    for (let y = groundY - 6; y < groundY + 10; y++) {
      for (let x = 0; x < W; x++) {
        if ((x + y * 3 + t * 2) % 11 < 4 && ((x >> 2) + (y >> 1)) % 3 !== 0) ctx.fillRect(x, y, 1, 1);
      }
    }
  }

  if (P.tint) {
    ctx.fillStyle = P.tint;
    ctx.fillRect(0, 0, W, H);
  }

  // Světlušky (soumrak, noc, mimo zimu)
  if (s.extras.fireflies !== false && (ph === 'noc' || ph === 'soumrak') && !winter) {
    const rf = rng(21);
    for (let i = 0; i < 16; i++) {
      const x = (rf() * W) | 0;
      const y = groundY - 6 + ((rf() * 24) | 0);
      if (!s.motion || (i * 3 + t) % 5 < 3) {
        ctx.fillStyle = '#f8ef8a';
        ctx.fillRect(x, y, 1, 1);
        ctx.fillStyle = 'rgba(248,239,138,.35)';
        ctx.fillRect(x - 1, y, 3, 1);
        ctx.fillRect(x, y - 1, 1, 3);
      }
    }
  }

  // Sněžení
  if (winter) {
    const rs = rng(5);
    ctx.fillStyle = 'rgba(255,255,255,.85)';
    for (let i = 0; i < W * 0.3; i++) {
      const x = ((rs() * W + t) % W) | 0;
      const y = ((rs() * H + t * 2) % H) | 0;
      ctx.fillRect(x, y, 1, 1);
    }
  }

  return { labels, groundPct: ((groundY + 22) / H) * 100, ground: g };
}
