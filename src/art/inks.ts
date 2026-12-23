/**
 * The gouache box: fixed colours used inside drawings that carry their own background
 * (avatars, stamps, seals, objects in illustrations). They do not change with the theme.
 */
export const inks = {
  ink: '#30242D',
  ivory: '#FFF9F1',
  paper: '#FFFDFA',
  cream: '#FBEBD3',
  berry: '#913552',
  rose: '#C9647E',
  pink: '#EBAFBC',
  blush: '#F6DCE2',
  sage: '#DDEBDD',
  mint: '#B9D3B6',
  leaf: '#6E9A6C',
  moss: '#456B4B',
  lavender: '#EAE3F8',
  lilac: '#C5B6E6',
  violet: '#8472B8',
  night: '#2D2C4E',
  dusk: '#4B4A7A',
  butter: '#F8E9B5',
  honey: '#EBBE62',
  ochre: '#C08A2C',
  peach: '#F8D5BF',
  apricot: '#EFA983',
  rust: '#CC6B42',
  clay: '#B57F57',
  cocoa: '#7A4A33',
  bark: '#54342A',
  sky: '#CFE2E6',
  blue: '#7FA3B1',
  plum: '#6A5468',
  mist: '#D9CFD6',
} as const;

/** SVG path of a circle, for places that need one path. */
export const circlePath = (cx: number, cy: number, r: number): string =>
  `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${r * 2} 0a${r} ${r} 0 1 0 ${-r * 2} 0Z`;

/** A soft flower or scalloped rosette with `n` petals. */
export function rosettePath(cx: number, cy: number, n: number, inner: number, outer: number, turn = 0): string {
  const f = (v: number) => Math.round(v * 100) / 100;
  const at = (r: number, i: number) => {
    const a = ((i / n) * 2 - 0.5) * Math.PI + turn;
    return [f(cx + Math.cos(a) * r), f(cy + Math.sin(a) * r)] as const;
  };
  const start = at(inner, -0.5);
  let d = `M${start[0]} ${start[1]}`;
  for (let i = 0; i < n; i++) {
    const c1 = at(outer * 1.22, i - 0.42);
    const c2 = at(outer * 1.22, i + 0.42);
    const e = at(inner, i + 0.5);
    d += `C${c1[0]} ${c1[1]} ${c2[0]} ${c2[1]} ${e[0]} ${e[1]}`;
  }
  return `${d}Z`;
}
