/** The QR picture is read back from what is drawn, the way a camera would, without the library that made it. */
import './natives';

import { screen } from '@testing-library/react-native';

import type { InvitationWithCode } from '@/domain/types';
import { config } from '@/data';
import { readInviteCode } from '@/features/people/codes';
import { InvitationCard } from '@/features/people/InvitationCard';
import { setAppForTests } from '@/state/app';
import { lightColors } from '@/ui/theme';

import { show } from './render';

const values = config as { siteUrl: string };
afterEach(() => {
  setAppForTests(null);
  Object.assign(values, { siteUrl: '' });
});

const MASKS: ((x: number, y: number) => boolean)[] = [
  (x, y) => (x + y) % 2 === 0, (_x, y) => y % 2 === 0, (x) => x % 3 === 0, (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(y / 2) + Math.floor(x / 3)) % 2 === 0, (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
  (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0, (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
];
const ALPHANUMERIC = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:';

/** Reads versions 2 and 3 with error correction M, which are one block. Nothing is repaired: one wrong module spoils the text. */
function decode(size: number, dark: (x: number, y: number) => boolean): string {
  const version = (size - 17) / 4;
  const words = { 2: 28, 3: 44 }[version];
  if (!words) throw new Error(`Not a version this test reads: ${size} modules`);
  // Format: two bits for the error correction, three for the mask, beside the upper left corner.
  const format = [0, 1, 2, 3, 4].reduce((bits, x) => bits * 2 + Number(dark(x, 8)), 0) ^ 0b10101;
  if (format >> 3 !== 0b00) throw new Error('Not error correction M');
  const mask = MASKS[format & 7]!;
  const reserved = (x: number, y: number) =>
    (x < 9 && y < 9) || (x >= size - 8 && y < 9) || (x < 9 && y >= size - 8) || x === 6 || y === 6
    || (Math.abs(x - (size - 7)) <= 2 && Math.abs(y - (size - 7)) <= 2);
  // Two columns at a time from the right, up and down in turn, past the timing column.
  let bits = '';
  for (let right = size - 1, up = true; right > 0; right -= right === 8 ? 3 : 2, up = !up) {
    for (let i = 0; i < size; i++) {
      const y = up ? size - 1 - i : i;
      for (const x of [right, right - 1]) if (!reserved(x, y)) bits += dark(x, y) !== mask(x, y) ? '1' : '0';
    }
  }
  bits = bits.slice(0, words * 8);
  let at = 0;
  const take = (n: number) => {
    at += n;
    return parseInt(bits.slice(at - n, at), 2);
  };
  let text = '';
  for (let mode = take(4); mode !== 0; mode = take(4)) {
    if (mode === 0b0100) for (let n = take(8); n > 0; n--) text += String.fromCharCode(take(8));
    else if (mode === 0b0010) {
      let n = take(9);
      for (; n > 1; n -= 2) {
        const pair = take(11);
        text += ALPHANUMERIC[Math.floor(pair / 45)]! + ALPHANUMERIC[pair % 45]!;
      }
      if (n) text += ALPHANUMERIC[take(6)]!;
    } else if (mode === 0b0001) {
      let n = take(10);
      for (; n >= 3; n -= 3) text += String(take(10)).padStart(3, '0');
      if (n) text += String(take(n === 2 ? 7 : 4)).padStart(n, '0');
    } else throw new Error(`Unknown mode ${mode}`);
  }
  return text;
}

interface Node { type: string; props: Record<string, unknown>; children: (Node | string)[] | null }
const inside = (node: Node | string): Node[] => (typeof node === 'string' ? [] : [node, ...(node.children ?? []).flatMap(inside)]);

it.each([
  ['7K3P9MXQ4R', ''], ['AB2CD3EF4G', ''], ['2345678923', ''], ['7K3P9MXQ4R', 'https://thenote.app'],
])('of an invitation leads to %s, with the site "%s"', async (code, siteUrl) => {
  Object.assign(values, { siteUrl });
  const invitation = { id: 'inv-1', code, created_at: '2026-12-20T10:00:00Z', expires_at: '2026-12-27T10:00:00Z' } as InvitationWithCode;
  await show(<InvitationCard invitation={invitation} />);
  const picture = screen.getByRole('image', { name: 'QR picture of the invitation' });
  const nodes = inside((picture as unknown as { toJSON: () => Node }).toJSON());
  const modules = nodes.find((n) => typeof n.props.d === 'string')!;
  const ground = nodes.find((n) => n.type.endsWith('Rect'))!;
  const spots = new Set([...String(modules.props.d).matchAll(/M(\d+) (\d+)h1v1h-1z/g)].map(([, x, y]) => `${x} ${y}`));
  const all = [...spots].map((spot) => spot.split(' ').map(Number) as [number, number]);
  const edge = Math.min(...all.flat());
  const size = Math.max(...all.flat()) - edge + 1;
  expect(edge).toBeGreaterThanOrEqual(4); // the empty border that cameras need
  expect(Number(ground.props.width)).toBe(size + 2 * edge);
  // Dark on light, also in dark mode.
  expect(JSON.stringify([modules.props.fill, ground.props.fill])).toBe(JSON.stringify([ink(lightColors.ink), ink(lightColors.surface)]));

  const dark = (x: number, y: number) => spots.has(`${x + edge} ${y + edge}`);
  // The three large squares and the small one by which a camera finds the picture.
  for (const [cx, cy, reach, light] of [[3, 3, 3, 2], [size - 4, 3, 3, 2], [3, size - 4, 3, 2], [size - 7, size - 7, 2, 1]] as const) {
    for (let x = -reach; x <= reach; x++) for (let y = -reach; y <= reach; y++) expect(dark(cx + x, cy + y)).toBe(Math.max(Math.abs(x), Math.abs(y)) !== light);
  }
  const text = decode(size, dark);
  expect(text).toBe(siteUrl ? `${siteUrl}/invite.html#${code}` : `thenote://invite/${code}`);
  expect(readInviteCode(text)).toBe(code);
});

// Chat apps and social networks put marks of their own before the #.
it.each(['?fbclid=IwAR0abcDEF1234567', '?utm_source=chat&x=1', ''])('reads the code from a link with "%s" in it', (query) => {
  expect(readInviteCode(`Here: https://note.example.org/invite.html${query}#AB2CD-EF3GH`)).toBe('AB2CDEF3GH');
  expect(readInviteCode(`https://note.example.org/invite${query}#ab2cdef3gh`)).toBe('AB2CDEF3GH');
});

/** The way the drawing library passes a colour on. */
const ink = (hex: string) => ({ type: 0, payload: (0xff000000 + parseInt(hex.slice(1), 16)) >>> 0 });
