// Generates the PWA / Apple touch icons as PNGs with zero dependencies.
// Design: a "+" made of game tiles on a dark background.
// Run: npm run icons
import { writeFileSync, mkdirSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

const BG = [0x12, 0x12, 0x13];
const GREEN = [0x6a, 0xaa, 0x64];
const YELLOW = [0xc9, 0xb4, 0x58];
const GREY = [0x3a, 0x3a, 0x3c];
const PATTERN = [
  [GREY, GREEN, GREY],
  [GREEN, GREEN, GREEN],
  [GREY, GREEN, YELLOW],
];

function crc32(buf) {
  let c,
    crc = 0xffffffff;
  for (let n = 0; n < buf.length; n++) {
    c = (crc ^ buf[n]) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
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

function png(size, pixel) {
  const raw = Buffer.alloc((size * 3 + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (size * 3 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      const [r, g, b] = pixel(x, y);
      const o = y * (size * 3 + 1) + 1 + x * 3;
      raw[o] = r;
      raw[o + 1] = g;
      raw[o + 2] = b;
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
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/** Color at a point in unit space [0,1]². `inset` shrinks the art (for maskable safe zone). */
function sample(u, v, inset) {
  const grid = 0.62 * inset;
  const start = (1 - grid) / 2;
  const gx = (u - start) / grid;
  const gy = (v - start) / grid;
  if (gx < 0 || gy < 0 || gx >= 1 || gy >= 1) return BG;
  const col = Math.floor(gx * 3);
  const row = Math.floor(gy * 3);
  const cell = 1 / 3;
  const gap = 0.045;
  const lx = gx - col * cell;
  const ly = gy - row * cell;
  const s = cell - gap;
  const ox = lx - gap / 2;
  const oy = ly - gap / 2;
  if (ox < 0 || oy < 0 || ox > s || oy > s) return BG;
  // rounded corners
  const r = s * 0.16;
  const cx = Math.min(Math.max(ox, r), s - r);
  const cy = Math.min(Math.max(oy, r), s - r);
  if ((ox - cx) ** 2 + (oy - cy) ** 2 > r * r) return BG;
  return PATTERN[row][col];
}

function icon(size, inset = 1) {
  const SS = 4; // supersampling for smooth edges
  return png(size, (x, y) => {
    const acc = [0, 0, 0];
    for (let i = 0; i < SS; i++)
      for (let j = 0; j < SS; j++) {
        const c = sample((x + (i + 0.5) / SS) / size, (y + (j + 0.5) / SS) / size, inset);
        acc[0] += c[0];
        acc[1] += c[1];
        acc[2] += c[2];
      }
    return acc.map((a) => Math.round(a / (SS * SS)));
  });
}

mkdirSync('public', { recursive: true });
writeFileSync('public/apple-touch-icon.png', icon(180));
writeFileSync('public/icon-192.png', icon(192));
writeFileSync('public/icon-512.png', icon(512));
writeFileSync('public/icon-maskable-512.png', icon(512, 0.8));
console.log('Icons written to public/');
