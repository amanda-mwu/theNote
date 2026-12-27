#!/usr/bin/env node
// Do two pictures of the home screen show the same widgets? The rest of the screen may move: a clock, a page still sliding in.
//   node tools/widget/same.mjs A.bmp B.bmp frames.json      Exit code 0: the same. 1: different. 2: not read. frames.json comes from HomeTests.testAdd.
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

/** A BMP without compression, as `sips` writes it, the first line at the bottom or at the top. */
function bitmap(file) {
  if (file.toString('latin1', 0, 2) !== 'BM') throw new Error('not a BMP');
  const [start, width, tall, bits] = [file.readUInt32LE(10), file.readInt32LE(18), file.readInt32LE(22), file.readUInt16LE(28)];
  const height = Math.abs(tall), step = bits / 8, row = Math.ceil((width * step) / 4) * 4;
  if ((bits !== 24 && bits !== 32) || width < 1 || height < 1 || file.length < start + row * height) throw new Error(`${width}x${height}, ${bits} bits, ${file.length} bytes`);
  return { width, height, at: (x, y) => start + (tall > 0 ? height - 1 - y : y) * row + x * step, file };
}

/** The share of points inside the widgets that differ clearly. */
export function changed(first, second, { screen, small, medium }) {
  const a = bitmap(first), b = bitmap(second);
  if (a.width !== b.width || a.height !== b.height) return 1;
  const scale = a.width / screen[0];
  let all = 0, other = 0;
  for (const [left, top, wide, high] of [small, medium]) {
    const [x0, y0, x1, y1] = [left, top, left + wide, top + high].map((value) => Math.round(value * scale));
    if (x0 < 0 || y0 < 0 || x1 > a.width || y1 > a.height || x1 <= x0 || y1 <= y0) throw new Error('a widget lies outside the picture');
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
      const p = a.at(x, y), q = b.at(x, y);
      all++;
      if ([0, 1, 2].some((c) => Math.abs(a.file[p + c] - b.file[q + c]) > 24)) other++;
    }
  }
  return other / all;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  try {
    const [a, b, frames] = process.argv.slice(2).map((name) => readFileSync(name));
    const share = changed(a, b, JSON.parse(frames));
    console.log(`${(share * 100).toFixed(3)} % changed`);
    process.exit(share < 0.0005 ? 0 : 1);
  } catch (e) {
    console.log(`not read: ${e.message}`);
    process.exit(2);
  }
}
