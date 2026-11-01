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
