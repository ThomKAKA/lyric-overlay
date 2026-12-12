// 生成 32×32 托盘图标（绿色圆角块 + 白色音符），零依赖、不联网。
// 手写 PNG：IHDR + IDAT(zlib) + IEND，供 assets/tray.png 使用。
import zlib from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(here, '..');
const OUT = path.join(ROOT, 'assets', 'tray.png');
const SIZE = 32;
const px = new Uint8Array(SIZE * SIZE * 4);

const put = (x, y, r, g, b, a = 255) => {
  if (x < 0 || y < 0 || x >= SIZE || y >= SIZE) return;
  const i = (y * SIZE + x) * 4;
  px[i] = r; px[i + 1] = g; px[i + 2] = b; px[i + 3] = a;
};

// 绿色圆角方块
{
  const x0 = 2, x1 = 29, y0 = 2, y1 = 29, r = 7;
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const cx = Math.min(Math.max(x, x0 + r), x1 - r);
      const cy = Math.min(Math.max(y, y0 + r), y1 - r);
      const dx = x - cx, dy = y - cy;
      if (x >= x0 && x <= x1 && y >= y0 && y <= y1 && dx * dx + dy * dy <= r * r) {
        put(x, y, 29, 185, 84);
      }
    }
  }
}

// 白色音符：符干 + 符头 + 符尾
{
  for (let y = 9; y <= 21; y++) for (let x = 14; x <= 16; x++) put(x, y, 255, 255, 255);
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const ex = (x - 11.5) / 4.6, ey = (y - 21.5) / 3.6;
      if (ex * ex + ey * ey <= 1) put(x, y, 255, 255, 255);
    }
  }
  for (let y = 9; y <= 15; y++) for (let x = 16; x <= 21; x++) put(x, y, 255, 255, 255);
}

// ---------- 最小 PNG 编码 ----------
const CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
const crc32 = (buf) => {
  let c = 0xffffffff;
  for (const b of buf) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const be32 = (n) => Buffer.from([(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255]);
const chunk = (type, data) => {
  const t = Buffer.from(type, 'ascii');
  const body = Buffer.concat([t, data]);
  return Buffer.concat([be32(data.length), body, be32(crc32(body))]);
};

const ihdr = Buffer.concat([be32(SIZE), be32(SIZE), Buffer.from([8, 6, 0, 0, 0])]);
const raw = Buffer.alloc((SIZE * 4 + 1) * SIZE);
for (let y = 0; y < SIZE; y++) {
  const row = y * (SIZE * 4 + 1);
  raw[row] = 0;
  Buffer.from(px.buffer, y * SIZE * 4, SIZE * 4).copy(raw, row + 1);
}
const png = Buffer.concat([
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
  chunk('IHDR', ihdr),
  chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
  chunk('IEND', Buffer.alloc(0)),
]);

mkdirSync(path.dirname(OUT), { recursive: true });
writeFileSync(OUT, png);
console.log(`已生成 ${OUT} (${png.length} 字节)`);
