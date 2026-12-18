// Draws the toolbar icons (navy tile, "2y", orange dot) as PNGs with no dependencies.
// Run: node extension/make-icons.js
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const GLYPHS = { // 5×7
  '2': ['01110', '10001', '00001', '00110', '01000', '10000', '11111'],
  'y': ['00000', '00000', '10001', '10001', '01111', '00001', '01110'],
};
const NAVY = [21, 25, 43], CREAM = [245, 243, 239], ORANGE = [240, 88, 42];

function draw(size) {
  const px = new Float32Array(size * size * 4);
  const set = (x, y, c, a = 1) => { const i = (y * size + x) * 4; px[i] = c[0]; px[i + 1] = c[1]; px[i + 2] = c[2]; px[i + 3] = Math.max(px[i + 3], a); };
  const S = 4; // supersampling
  const r = size * 0.24;
  const inRounded = (x, y) => { const cx = Math.min(Math.max(x, r), size - r), cy = Math.min(Math.max(y, r), size - r); return (x - cx) ** 2 + (y - cy) ** 2 <= r * r; };
  const dot = { x: size * 0.8, y: size * 0.2, r: size * 0.15 };
  const cell = size * 0.062, textW = 11 * cell, x0 = (size - textW) / 2 - size * 0.03, y0 = size * 0.33;
  const inText = (x, y) => {
    const gx = Math.floor((x - x0) / cell), gy = Math.floor((y - y0) / cell);
    if (gy < 0 || gy > 6) return false;
    if (gx >= 0 && gx < 5) return GLYPHS['2'][gy][gx] === '1';
    if (gx >= 6 && gx < 11) return GLYPHS.y[gy][gx - 6] === '1';
    return false;
  };
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let tile = 0, text = 0, d = 0;
    for (let sy = 0; sy < S; sy++) for (let sx = 0; sx < S; sx++) {
      const fx = x + (sx + 0.5) / S, fy = y + (sy + 0.5) / S;
      const inDot = (fx - dot.x) ** 2 + (fy - dot.y) ** 2 <= dot.r ** 2;
      if (inDot) d++;
      else if (inRounded(fx, fy)) { tile++; if (inText(fx, fy)) text++; }
    }
    const n = S * S;
    const cover = (tile + d) / n;
    if (!cover) continue;
    const mix = (a, b, t) => a.map((v, i) => v * (1 - t) + b[i] * t);
    let c = tile ? mix(NAVY, CREAM, text / tile) : ORANGE;
    if (tile && d) c = mix(c, ORANGE, d / (tile + d));
    set(x, y, c, cover);
  }
  return px;
}

function png(size, px) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    for (let x = 0; x < size * 4; x++) raw[y * (size * 4 + 1) + 1 + x] = Math.round(x % 4 === 3 ? px[y * size * 4 + x] * 255 : px[y * size * 4 + x]);
  }
  const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (b) => { let c = 0xffffffff; for (const v of b) c = crcTable[(c ^ v) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

for (const size of [16, 32, 48, 128]) fs.writeFileSync(path.join(__dirname, 'icons', `${size}.png`), png(size, draw(size)));
console.log('icons written');
