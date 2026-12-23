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
  display: t(fonts.heading, 32, 39, -0.5),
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
  hand: t(fonts.hand, 28, 33),
  handSmall: t(fonts.hand, 22, 27),
};

/**
 * Everything grows to 200%. The two heading sizes start large, so they stop a little
 * earlier; long words then still fit on a 320 px screen.
 */
export const DEFAULT_MAX_FONT_SCALE = 2;
export const maxFontScale: Partial<Record<TextVariant, number>> = { display: 1.5, title: 1.7 };
