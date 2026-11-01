import { writeFileSync } from 'node:fs';
import { deflateSync, crc32 } from 'node:zlib';

function chunk(name, data) {
  const type = Buffer.from(name);
  const length = Buffer.alloc(4);
  const crc = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  crc.writeUInt32BE(crc32(Buffer.concat([type, data])));
  return Buffer.concat([length, type, data, crc]);
}

function rounded(x, y, x0, y0, x1, y1, radius) {
  const nearestX = Math.max(x0 + radius, Math.min(x1 - radius, x));
  const nearestY = Math.max(y0 + radius, Math.min(y1 - radius, y));
  return Math.hypot(x - nearestX, y - nearestY) < radius;
}

function color(x, y) {
  if (!rounded(x, y, 1, 1, 127, 127, 29)) return [0, 0, 0, 0];
  const dark = [28, 68, 55, 255];
  const ink = [250, 225, 155, 255];
  if (!rounded(x, y, 4, 4, 124, 124, 26)) return [60, 96, 75, 255];
  const corners = [
    [28, 30, 53, 36], [28, 30, 34, 54], [75, 30, 100, 36], [94, 30, 100, 54],
    [28, 92, 53, 98], [28, 74, 34, 98], [75, 92, 100, 98], [94, 74, 100, 98]
  ];
  if (corners.some(([x0, y0, x1, y1]) => x >= x0 && x <= x1 && y >= y0 && y <= y1)) return ink;
  if (rounded(x, y, 43, 52, 85, 59, 3.5) || rounded(x, y, 43, 70, 73, 77, 3.5)) return ink;
  return dark;
}

for (const size of [16, 32, 48, 128]) {
  const stride = size * 4 + 1;
  const pixels = Buffer.alloc(stride * size);
  const samples = 4;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const total = [0, 0, 0, 0];
      for (let sy = 0; sy < samples; sy++) {
        for (let sx = 0; sx < samples; sx++) {
          const rgba = color((x + (sx + 0.5) / samples) * 128 / size, (y + (sy + 0.5) / samples) * 128 / size);
          for (let c = 0; c < 4; c++) total[c] += rgba[c];
        }
      }
      const offset = y * stride + x * 4 + 1;
      for (let c = 0; c < 3; c++) pixels[offset + c] = total[3] ? Math.round(total[c] * 255 / total[3]) : 0;
      pixels[offset + 3] = Math.round(total[3] / (samples * samples));
    }
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header[8] = 8;
  header[9] = 6;
  const png = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', header), chunk('IDAT', deflateSync(pixels)), chunk('IEND', Buffer.alloc(0))]);
  writeFileSync(new URL(`../extension/assets/icon${size}.png`, import.meta.url), png);
}
