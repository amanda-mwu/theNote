import { StyleSheet, Text as RNText, type TextProps as RNTextProps } from 'react-native';
import { maxFontScale, scaleText, useTheme, type TextVariant } from '../theme';

export type TextTone = 'ink' | 'muted' | 'faint' | 'primary' | 'danger' | 'onPrimary';

export interface TextProps extends RNTextProps {
  /** Default `body`. */
  variant?: TextVariant;
  /** Default `ink`. */
  tone?: TextTone;
  /** Overrides `tone`; for text on stationery, envelopes and tinted surfaces. */
  color?: string | undefined;
  align?: 'left' | 'center' | 'right';
}

const headings: readonly TextVariant[] = ['display', 'title', 'heading'];

/** All text goes through here. Follows the system text size up to 200%. */
export function Text({ variant = 'body', tone = 'ink', color, align, style, maxFontSizeMultiplier, ...rest }: TextProps) {
  const { colors, typography, fontScale } = useTheme();
  const tones: Record<TextTone, string> = {
    ink: colors.ink, muted: colors.inkMuted, faint: colors.inkFaint,
    primary: colors.primary, danger: colors.danger, onPrimary: colors.onPrimary,
  };
  const flat = StyleSheet.flatten([typography[variant], { color: color ?? tones[tone] }, align ? { textAlign: align } : null, style]) ?? {};
  return (
    <RNText
      accessibilityRole={headings.includes(variant) ? 'header' : undefined}
      {...rest}
      allowFontScaling={false}
      style={scaleText(flat, fontScale, maxFontSizeMultiplier ?? maxFontScale[variant])}
    />
  );
}
