import type { TextStyle } from 'react-native';
import { Caveat_600SemiBold } from '@expo-google-fonts/caveat/600SemiBold';
import { Fraunces_500Medium } from '@expo-google-fonts/fraunces/500Medium';
import { Fraunces_600SemiBold } from '@expo-google-fonts/fraunces/600SemiBold';
import { NunitoSans_400Regular } from '@expo-google-fonts/nunito-sans/400Regular';
import { NunitoSans_600SemiBold } from '@expo-google-fonts/nunito-sans/600SemiBold';
import { NunitoSans_700Bold } from '@expo-google-fonts/nunito-sans/700Bold';

/** Pass to `useFonts` / `Font.loadAsync`. Imported by weight so only these six files are bundled. */
export const fontMap = {
  Caveat_600SemiBold,
  Fraunces_500Medium,
  Fraunces_600SemiBold,
  NunitoSans_400Regular,
  NunitoSans_600SemiBold,
  NunitoSans_700Bold,
};

/** Each weight is its own family: never add `fontWeight`, Android would fake a second bold. */
export const fonts = {
  heading: 'Fraunces_600SemiBold',
  headingMedium: 'Fraunces_500Medium',
  body: 'NunitoSans_400Regular',
  bodySemi: 'NunitoSans_600SemiBold',
  bodyBold: 'NunitoSans_700Bold',
  hand: 'Caveat_600SemiBold',
} as const satisfies Record<string, keyof typeof fontMap>;

export type TextVariant =
  | 'display' | 'title' | 'heading' | 'subheading'
  | 'body' | 'bodyStrong' | 'label' | 'caption' | 'overline'
  | 'letter' | 'question' | 'hand' | 'handSmall';

type TypeStyle = Required<Pick<TextStyle, 'fontFamily' | 'fontSize' | 'lineHeight' | 'letterSpacing'>>;

const t = (fontFamily: string, fontSize: number, lineHeight: number, letterSpacing = 0): TypeStyle =>
  ({ fontFamily, fontSize, lineHeight, letterSpacing });

export const typography: Record<TextVariant, TypeStyle> = {
  /** Onboarding and celebration only. */
  display: t(fonts.heading, 32, 40, -0.5),
  /** One per screen. */
  title: t(fonts.heading, 25, 32, -0.3),
  heading: t(fonts.heading, 20, 27, -0.1),
  subheading: t(fonts.bodyBold, 17, 24),
  body: t(fonts.body, 16, 24),
  bodyStrong: t(fonts.bodyBold, 16, 24),
  label: t(fonts.bodySemi, 15, 21),
  caption: t(fonts.body, 14, 20),
  overline: t(fonts.bodyBold, 13, 18, 0.2),
  /** The person's own words in a note or answer. */
  letter: t(fonts.body, 18, 30),
  /** The person's own words in a question. */
  question: t(fonts.headingMedium, 23, 33, -0.1),
  /** Names on envelopes, sign-offs. Never for instructions. */
  hand: t(fonts.hand, 28, 34),
  handSmall: t(fonts.hand, 22, 27),
};

/**
 * Reading text grows to 200%. What starts large stops a little earlier, so the order of sizes stays
 * and long words still fit on a 320 px screen.
 */
export const DEFAULT_MAX_FONT_SCALE = 2;
export const maxFontScale: Partial<Record<TextVariant, number>> = {
  display: 1.5, title: 1.7, heading: 1.8, question: 1.8, hand: 1.6, handSmall: 1.8,
};

/**
 * Applies the system text size here, with `allowFontScaling={false}` on the native text. Android 14 and
 * later enlarge big numbers less than small ones, and treat font size and line height as separate
 * numbers: left to it, the lines become too low for the letters and cut off their tails.
 */
export function scaleText<T extends TextStyle>(style: T, fontScale: number, max: number = DEFAULT_MAX_FONT_SCALE): T {
  const by = Math.min(fontScale, Math.max(max, 1));
  if (by === 1) return style;
  const { fontSize, lineHeight, letterSpacing } = style;
  return {
    ...style,
    ...(typeof fontSize === 'number' ? { fontSize: fontSize * by } : null),
    ...(typeof lineHeight === 'number' ? { lineHeight: lineHeight * by } : null),
    ...(typeof letterSpacing === 'number' ? { letterSpacing: letterSpacing * by } : null),
  };
}
