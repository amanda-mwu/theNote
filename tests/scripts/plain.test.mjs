// The check of the iPhone's app switcher: a page with one line of words on it is not plain paper.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { look } from '../../tools/ios/plain.mjs';

function picture(bits, paint = () => [0x23, 0x1a, 0x1f], [width, height] = [401, 600]) {
  const step = bits / 8, row = Math.ceil((width * step) / 4) * 4;
  const file = Buffer.alloc(54 + row * height);
  file.write('BM');
  file.writeUInt32LE(54, 10); file.writeInt32LE(width, 18); file.writeInt32LE(height, 22); file.writeUInt16LE(bits, 28);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) paint(x, y).forEach((v, c) => { file[54 + y * row + x * step + 2 - c] = v; });
  return file;
}
const paper = [0x23, 0x1a, 0x1f];

test('plain paper is plain, with its colour and size', () => {
  for (const bits of [24, 32]) assert.deepEqual(look(picture(bits)), { width: 401, height: 600, colour: '#231a1f', other: 0 });
  assert.equal(look(picture(24, (x, y) => paper.map((v) => v + ((x + y) % 5)))).other, 0); // the noise of a compressed picture
});

test('words are noticed wherever they are, even one point', () => {
  for (const bits of [24, 32]) for (const [a, b] of [[0, 0], [400, 599], [17, 300]]) {
    assert.ok(look(picture(bits, (x, y) => (x === a && y === b ? [240, 240, 240] : paper))).other > 0);
  }
});

test('what cannot be read is never called plain', () => {
  assert.throws(() => look(Buffer.from('\x89PNG and more')), /not a BMP/);
  assert.throws(() => look(picture(24).subarray(0, 5000)), /only 401x600/);
  assert.throws(() => look(picture(24, () => paper, [120, 260])), /only 120x260/);
});
