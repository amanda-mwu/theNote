import { maxFontScale, scaleText, typography, type TextVariant } from '@/ui/theme';

/**
 * Room the letters need, as a part of the font size: what the font file declares above and below the
 * baseline, and how far its letters (with accents and tails) really reach.
 */
const FONTS = {
  Fraunces: { ascent: 0.978, descent: 0.255, top: 0.912, tail: 0.245 },
  Caveat: { ascent: 0.96, descent: 0.3, top: 0.873, tail: 0.235 },
  NunitoSans: { ascent: 1.011, descent: 0.353, top: 1, tail: 0.213 },
};

/** Android spreads what is missing or left over in a line evenly above and below, then cuts at its edges. */
function fits(family: string, fontSize: number, lineHeight: number) {
  const font = FONTS[family.split('_')[0] as keyof typeof FONTS];
  const half = (lineHeight - (font.ascent + font.descent) * fontSize) / 2;
  return font.ascent * fontSize + half >= font.top * fontSize && font.descent * fontSize + half >= font.tail * fontSize;
}

const variants = Object.keys(typography) as TextVariant[];

test.each(variants)('%s is never cut off, from the smallest to the largest text size', (variant) => {
  for (let scale = 0.8; scale <= 3.2; scale += 0.05) {
    const style = scaleText(typography[variant], scale, maxFontScale[variant]);
    expect({ scale, fits: fits(style.fontFamily, style.fontSize, style.lineHeight) }).toEqual({ scale, fits: true });
    expect(style.fontSize / typography[variant].fontSize).toBeCloseTo(Math.min(scale, maxFontScale[variant] ?? 2));
  }
});

test('the check notices lines that are too low for the letters', () => {
  // About what Android 14 made of the heading at 200% when it scaled the two numbers by itself.
  expect(fits(typography.heading.fontFamily, 36, 40)).toBe(false);
});

test('leaves out what a style does not have', () => {
  expect(scaleText({ fontSize: 10 }, 2)).toEqual({ fontSize: 20 });
  const style = { fontSize: 10, lineHeight: 14 };
  expect(scaleText(style, 1)).toBe(style);
});
