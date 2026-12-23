import type { ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import type { StationeryId } from '../../domain/catalog';
import { StationeryEdge } from '../../art';
import { useTheme } from '../theme';
import { Text } from './Text';

export interface CardProps {
  children: ReactNode;
  /** `outline` (default) groups settings; `raised` for one highlighted thing; `sunken` for reference text. */
  variant?: 'outline' | 'raised' | 'sunken';
  /** Turn off for lists of rows that carry their own padding. */
  padded?: boolean;
  style?: StyleProp<ViewStyle>;
}

/** A plain sheet of paper. Do not nest cards. */
export function Card({ children, variant = 'outline', padded = true, style }: CardProps) {
  const { colors, radii, shadows } = useTheme();
  return (
    <View
      style={[
        {
          borderRadius: radii.lg,
          backgroundColor: variant === 'sunken' ? colors.surfaceSunken : colors.surface,
          borderWidth: variant === 'sunken' ? 0 : 1,
          borderColor: colors.border,
          boxShadow: variant === 'raised' ? shadows.raised : shadows.none,
        },
        padded ? styles.padded : styles.clip,
        style,
      ]}
    >
      {children}
    </View>
  );
}

export interface LetterPaperProps {
  stationery: StationeryId;
  /** The person's words. Leave out when `children` holds a `LetterInput`. */
  body?: string | undefined;
  /** `question` sets the words larger. */
  variant?: 'letter' | 'question';
  /** Small line above the words, such as "Dear Grandma" or a date. */
  greeting?: string | undefined;
  /** Handwritten sign-off, right aligned. */
  signature?: string | undefined;
  children?: ReactNode;
  /** Smallest height of the writing area. */
  minHeight?: number;
  /** Off for a preview inside a list. */
  decorated?: boolean;
  style?: StyleProp<ViewStyle>;
}

/** A sheet of stationery. The drawings take their own space, so words never run over them. */
export function LetterPaper({
  stationery, body, variant = 'letter', greeting, signature, children, minHeight = 160, decorated = true, style,
}: LetterPaperProps) {
  const t = useTheme();
  const s = t.stationery(stationery);
  return (
    <View style={[styles.paper, { backgroundColor: s.paper, borderColor: s.paperEdge, borderRadius: t.radii.paper, boxShadow: t.shadows.raised }, style]}>
      {decorated ? <StationeryEdge id={stationery} edge="head" /> : null}
      <View style={[styles.words, { minHeight }]}>
        {greeting ? <Text variant="label" color={s.inkMuted}>{greeting}</Text> : null}
        {body !== undefined ? <Text variant={variant} color={s.ink} selectable>{body}</Text> : null}
        {children}
        {signature ? <Text variant="hand" color={s.accent} align="right" style={styles.signature}>{signature}</Text> : null}
      </View>
      {decorated ? <StationeryEdge id={stationery} edge="foot" /> : null}
    </View>
  );
}

export interface DividerProps { inset?: number; style?: StyleProp<ViewStyle> }

export function Divider({ inset = 0, style }: DividerProps) {
  const { colors } = useTheme();
  return <View style={[{ height: 1, marginLeft: inset, backgroundColor: colors.border }, style]} />;
}

const styles = StyleSheet.create({
  padded: { padding: 16 },
  clip: { overflow: 'hidden' },
  paper: { borderWidth: 1, overflow: 'hidden', width: '100%' },
  words: { flexGrow: 1, paddingHorizontal: 24, paddingTop: 14, paddingBottom: 18, gap: 12 },
  signature: { marginTop: 4 },
});
