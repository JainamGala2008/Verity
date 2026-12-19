// Draws the toolbar icons (the Verity logo: navy-to-teal tile, white V, amber dot) as PNGs with no dependencies.
// Run: node extension/make-icons.js
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

// Same shapes as public/icon.svg, on a 512-unit grid.
const lerp = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const TILE = [[28, 26, 100], [22, 64, 111], [14, 119, 123]], AMBER = [255, 200, 87], V_TOP = [255, 255, 255], V_BOTTOM = [205, 243, 238];
const segDist = (px, py, ax, ay, bx, by) => {
  const dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(px - ax - t * dx, py - ay - t * dy);
};

function draw(size) {
  const px = new Float32Array(size * size * 4);
  const S = 4, k = 512 / size;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let acc = [0, 0, 0], cover = 0;
    for (let sy = 0; sy < S; sy++) for (let sx = 0; sx < S; sx++) {
      const u = (x + (sx + 0.5) / S) * k, v = (y + (sy + 0.5) / S) * k;
      const cx = Math.min(Math.max(u, 120), 392), cy = Math.min(Math.max(v, 120), 392);
      if ((u - cx) ** 2 + (v - cy) ** 2 > 120 * 120) continue;
      const t = (u + v) / 1024;
      let c = t < 0.5 ? lerp(TILE[0], TILE[1], t * 2) : lerp(TILE[1], TILE[2], (t - 0.5) * 2);
      const dDot = Math.hypot(u - 378, v - 126);
      if (dDot < 96) c = lerp(c, AMBER, 0.45 * (1 - dDot / 96) ** 2);
      const dV = Math.min(segDist(u, v, 136, 165, 256, 362), segDist(u, v, 256, 362, 378, 165));
      if (dV <= 25) c = lerp(V_TOP, V_BOTTOM, Math.max(0, Math.min(1, (v - 140) / 247)));
      if (dDot <= 39.5) c = AMBER;
      acc = acc.map((a, i) => a + c[i]); cover++;
    }
    if (!cover) continue;
    const i = (y * size + x) * 4;
    px[i] = acc[0] / cover; px[i + 1] = acc[1] / cover; px[i + 2] = acc[2] / cover; px[i + 3] = cover / (S * S);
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
