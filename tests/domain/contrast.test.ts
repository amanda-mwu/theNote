import { ENVELOPES, STATIONERY } from '@/domain/catalog';
import { darkColors, lightColors, type ThemeColors } from '@/ui/theme/colors';
import { personThemes } from '@/ui/theme/people';
import { envelopeColors, stationeryThemes } from '@/ui/theme/stationery';

/** WCAG contrast of two solid colours. */
function contrast(a: string, b: string) {
  const [x, y] = [a, b].map((hex) => {
    const [red, green, blue] = [1, 3, 5].map((at) => {
      const c = parseInt(hex.slice(at, at + 2), 16) / 255;
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    }) as [number, number, number];
    return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
  }) as [number, number];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

/** Every pair that is too weak, so that a failure names the colours. */
const weak = (least: number, pairs: [name: string, on: string, color: string][]) =>
  pairs.filter(([, on, color]) => !(contrast(on, color) >= least)).map(([name, on, color]) => `${name}: ${contrast(on, color).toFixed(2)}`);

const pages: Record<'light' | 'dark', ThemeColors> = { light: lightColors, dark: darkColors };

describe.each(['light', 'dark'] as const)('%s', (scheme) => {
  const page = pages[scheme];

  test('words on every paper can be read', () => {
    expect(weak(4.5, STATIONERY.flatMap(({ id }) => {
      const { paper, ink, inkMuted, accent } = stationeryThemes[scheme][id];
      return [[`${id} ink`, paper, ink], [`${id} inkMuted`, paper, inkMuted], [`${id} accent`, paper, accent]] as [string, string, string][];
    }))).toEqual([]);
  });

  test('the name on every envelope in every paper can be read', () => {
    expect(weak(4.5, STATIONERY.flatMap((paper) => ENVELOPES.flatMap((envelope) => {
      const { base, flap, fold, ink } = envelopeColors(scheme, paper.id, envelope.id);
      return [['base', base], ['flap', flap], ['fold', fold]].map(([part, on]) =>
        [`${paper.id} ${envelope.id} ${part}`, on, ink] as [string, string, string]);
    })))).toEqual([]);
  });

  test('words and outlines on the page can be read', () => {
    expect(weak(4.5, [
      ...(['ink', 'inkMuted', 'inkFaint', 'primary', 'danger'] as const).flatMap((color) =>
        (['background', 'surface'] as const).map((on) => [`${color} on ${on}`, page[on], page[color]] as [string, string, string])),
      ['onPrimary', page.primary, page.onPrimary],
      ['onPrimary, pressed', page.primaryPressed, page.onPrimary],
      ['onPrimarySoft', page.primarySoft, page.onPrimarySoft],
      ['onDanger', page.danger, page.onDanger],
      ['onDangerSoft', page.dangerSoft, page.onDangerSoft],
      ['onSuccessSoft', page.successSoft, page.onSuccessSoft],
      ['onWarningSoft', page.warningSoft, page.onWarningSoft],
      ['onInfoSoft', page.infoSoft, page.onInfoSoft],
    ])).toEqual([]);
    expect(weak(3, (['borderStrong', 'focus'] as const).flatMap((color) =>
      (['background', 'surface'] as const).map((on) => [`${color} on ${on}`, page[on], page[color]] as [string, string, string])))).toEqual([]);
  });

  test('the colour given to a person can be read and seen', () => {
    const people = Object.entries(personThemes[scheme]);
    expect(weak(4.5, people.map(([name, { soft, onSoft }]) => [name, soft, onSoft]))).toEqual([]);
    expect(weak(3, people.map(([name, { strong }]) => [name, page.background, strong]))).toEqual([]);
  });
});

test('the check notices weak colours', () => {
  expect(contrast('#000000', '#FFFFFF')).toBeCloseTo(21);
  expect(weak(4.5, [['grey on white', '#FFFFFF', '#777777']])).toEqual(['grey on white: 4.48']);
});
