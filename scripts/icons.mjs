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
