// Writes icons/icon-192.png, icon-512.png, apple-touch-icon.png (180, opaque) and icon.svg.
// Run from the project root: node tools/make-icons.js. Uses only zlib and fs.
// Design: gold coin with an "M" on a black background.
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const OUT = path.join(__dirname, '..', 'icons');
const BG = [0x11, 0x11, 0x11];
const GOLD = [0xe8, 0xb7, 0x30];
const RING = [0xa8, 0x7a, 0x10];
const INK = [0x7a, 0x56, 0x08];
// Shapes as fractions of the icon size.
const COIN_R = 0.32, RING_R = 0.25, RING_W = 0.02, M_W = 0.05, RADIUS = 0.22;
const M_PTS = [[0.38, 0.62], [0.38, 0.38], [0.5, 0.52], [0.62, 0.38], [0.62, 0.62]];
const SS = 4; // supersampling per axis, for smooth edges

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}

function segDist(u, v, [ax, ay], [bx, by]) {
  const dx = bx - ax, dy = by - ay;
  const t = Math.max(0, Math.min(1, ((u - ax) * dx + (v - ay) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(u - (ax + t * dx), v - (ay + t * dy));
}

function colorAt(u, v) {
  const d = Math.hypot(u - 0.5, v - 0.5);
  if (d > COIN_R) return BG;
  for (let i = 0; i < M_PTS.length - 1; i++) {
    if (segDist(u, v, M_PTS[i], M_PTS[i + 1]) <= M_W / 2) return INK;
  }
  if (Math.abs(d - RING_R) <= RING_W / 2) return RING;
  return GOLD;
}

function insideCorners(u, v) {
  const r = RADIUS;
  const cx = Math.min(Math.max(u, r), 1 - r), cy = Math.min(Math.max(v, r), 1 - r);
  return (u - cx) ** 2 + (v - cy) ** 2 <= r * r;
}

// rounded: transparent corners (for 192/512); apple-touch-icon stays opaque (iOS rounds it).
function png(size, rounded) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0; // filter: none
    for (let x = 0; x < size; x++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const u = (x + (sx + 0.5) / SS) / size, v = (y + (sy + 0.5) / SS) / size;
          if (rounded && !insideCorners(u, v)) continue;
          const c = colorAt(u, v);
          r += c[0]; g += c[1]; b += c[2]; a++;
        }
      }
      const o = y * (size * 4 + 1) + 1 + x * 4;
      raw[o] = a ? Math.round(r / a) : 0;
      raw[o + 1] = a ? Math.round(g / a) : 0;
      raw[o + 2] = a ? Math.round(b / a) : 0;
      raw[o + 3] = Math.round((a / (SS * SS)) * 255);
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0; // 8-bit RGBA
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

function svg() {
  const n = (f) => +(f * 512).toFixed(1);
  const hex = (c) => '#' + c.map((x) => x.toString(16).padStart(2, '0')).join('');
  const pts = M_PTS.map(([u, v]) => `${n(u)},${n(v)}`).join(' ');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">` +
    `<rect width="512" height="512" rx="${n(RADIUS)}" fill="${hex(BG)}"/>` +
    `<circle cx="256" cy="256" r="${n(COIN_R)}" fill="${hex(GOLD)}"/>` +
    `<circle cx="256" cy="256" r="${n(RING_R)}" fill="none" stroke="${hex(RING)}" stroke-width="${n(RING_W)}"/>` +
    `<polyline points="${pts}" fill="none" stroke="${hex(INK)}" stroke-width="${n(M_W)}" stroke-linecap="round" stroke-linejoin="round"/>` +
    `</svg>\n`;
}

fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(path.join(OUT, 'icon-192.png'), png(192, true));
fs.writeFileSync(path.join(OUT, 'icon-512.png'), png(512, true));
fs.writeFileSync(path.join(OUT, 'apple-touch-icon.png'), png(180, false));
fs.writeFileSync(path.join(OUT, 'icon.svg'), svg());
console.log('icons written to', OUT);
