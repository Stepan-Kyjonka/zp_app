/**
 * Vygeneruje ikony appky (vlastní pixel art) bez externích nástrojů:
 * PNG se skládá ručně přes zlib. Spuštění: `node scripts/make-icons.mjs`
 */
import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';

// Smrk 9×12 na pozadí 16×16 (stejný sprite jako v appce)
const TREE = [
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
];
const COL = { D: [0x2f, 0x6b, 0x3a], L: [0x6f, 0xb2, 0x5a], T: [0x5a, 0x3b, 0x22] };
const BG_TOP = [0xcf, 0xe0, 0xe6];
const BG_BOT = [0x4a, 0x7a, 0x3c];

/** Mřížka 16×16 RGB; `pad` = okraj pro maskable ikony */
function grid(pad) {
  const n = 16;
  const g = [];
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const t = y < 12 ? 0 : 1; // obloha / zem
      g.push(t ? BG_BOT : BG_TOP);
    }
  }
  const ox = 4 - pad;
  const oy = 2 - pad;
  TREE.forEach((row, ry) =>
    [...row].forEach((ch, rx) => {
      if (ch === '.') return;
      const x = ox + rx + pad;
      const y = oy + ry + pad;
      if (x >= 0 && x < n && y >= 0 && y < n) g[y * n + x] = COL[ch];
    }),
  );
  return g;
}

function crc32(buf) {
  let c;
  const table = [];
  for (let n = 0; n < 256; n++) {
    c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  let crc = 0xffffffff;
  for (const b of buf) crc = table[(crc ^ b) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}

function png(size, g) {
  const scale = size / 16;
  const raw = Buffer.alloc((size * 3 + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (size * 3 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      const p = g[Math.floor(y / scale) * 16 + Math.floor(x / scale)];
      const o = y * (size * 3 + 1) + 1 + x * 3;
      raw[o] = p[0];
      raw[o + 1] = p[1];
      raw[o + 2] = p[2];
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

function svg(g) {
  let rects = '';
  g.forEach((p, i) => {
    rects += `<rect x="${i % 16}" y="${Math.floor(i / 16)}" width="1" height="1" fill="rgb(${p.join(',')})"/>`;
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" shape-rendering="crispEdges">${rects}</svg>`;
}

mkdirSync('public/icons', { recursive: true });
const normal = grid(0);
writeFileSync('public/icons/icon-192.png', png(192, normal));
writeFileSync('public/icons/icon-512.png', png(512, normal));
writeFileSync('public/icons/apple-touch-icon.png', png(176, normal));
// Maskable: strom je stejný, pozadí plné – vešel se do bezpečné zóny
writeFileSync('public/icons/maskable-512.png', png(512, normal));
writeFileSync('public/favicon.svg', svg(normal));
console.log('Ikony vygenerovány do public/icons a public/favicon.svg');
