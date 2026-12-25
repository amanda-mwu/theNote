#!/usr/bin/env node
// Is a picture nothing but plain paper? node tools/ios/plain.mjs PICTURE.bmp   Exit code 0: one colour. 1: something is on it. 2: not read.
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

/** Of a BMP without compression, as `sips` writes it: its size, its colour in the middle, and the share of points that have another one. */
export function look(file) {
  if (file.toString('latin1', 0, 2) !== 'BM') throw new Error('not a BMP');
  const [start, width, height, bits] = [file.readUInt32LE(10), file.readInt32LE(18), Math.abs(file.readInt32LE(22)), file.readUInt16LE(28)];
  if (bits !== 24 && bits !== 32) throw new Error(`${bits} bits a point`);
  const step = bits / 8, row = Math.ceil((width * step) / 4) * 4;
  if (width < 300 || height < 300 || file.length < start + row * height) throw new Error(`only ${width}x${height}, ${file.length} bytes`);
  const at = (x, y) => start + y * row + x * step;
  const middle = at(width >> 1, height >> 1);
  let other = 0;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const p = at(x, y);
    for (let c = 0; c < 3; c++) if (Math.abs(file[p + c] - file[middle + c]) > 8) { other++; break; }
  }
  const colour = `#${[2, 1, 0].map((c) => file[middle + c].toString(16).padStart(2, '0')).join('')}`;
  return { width, height, colour, other: other / (width * height) };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  try {
    const { width, height, colour, other } = look(readFileSync(process.argv[2]));
    console.log(`${width}x${height}, ${colour}, ${(other * 100).toFixed(3)} % of another colour`);
    process.exit(other === 0 ? 0 : 1);
  } catch (e) {
    console.log(`not read: ${e.message}`);
    process.exit(2);
  }
}
