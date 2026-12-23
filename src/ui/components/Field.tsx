import { useEffect, useState, type ComponentProps, type ReactNode } from 'react';
import { AccessibilityInfo, Platform, StyleSheet, TextInput, View, type TextInputProps } from 'react-native';
import type { StationeryId } from '../../domain/catalog';
import { LIMITS } from '../../domain/limits';
import { Icon, type IconName } from '../../art';
import { maxFontScale, scaleText, useTheme } from '../theme';
import { Text } from './Text';

/** Same rule as the server: trimmed, NFC, counted in code points. */
export const countCharacters = (text: string): number => Array.from(text.normalize('NFC').trim()).length;

/** Speaks a message when it appears. Android uses the live region, iOS needs the call. */
function useAnnounce(message: string | undefined) {
  useEffect(() => {
    if (message && Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility(message);
  }, [message]);
}

const FieldNote = ({ helper, error }: { helper?: string | undefined; error?: string | undefined }) => {
  const { colors } = useTheme();
  if (error) {
    return (
      <View style={styles.note} accessibilityLiveRegion="assertive">
        <View style={styles.noteIcon}><Icon name="warning" color={colors.danger} size={18} /></View>
        <Text variant="caption" tone="danger" style={styles.noteText}>{error}</Text>
      </View>
    );
  }
  return helper ? <Text variant="caption" tone="muted" style={styles.helper}>{helper}</Text> : null;
};

/** Appears near the limit; `over` changes words and icon as well as colour. */
export function CharacterCount({ value, limit, color }: { value: string; limit: number; color?: string | undefined }) {
  const { colors } = useTheme();
  const left = limit - countCharacters(value);
  if (left > LIMITS.countVisibleAt) return null;
  const over = left < 0;
  return (
    <View style={styles.count} accessibilityLiveRegion={left <= 20 ? 'polite' : 'none'}>
      {over ? <Icon name="warning" color={color ?? colors.danger} size={16} /> : null}
      <Text variant="caption" color={color ?? (over ? colors.danger : colors.inkMuted)}>
        {over ? `${-left} over the limit` : `${left} left`}
      </Text>
    </View>
  );
}

export interface TextFieldProps extends Omit<TextInputProps, 'style'> {
  label: string;
  /** In front, for a field everybody knows, such as a search. The label is then only spoken. */
  icon?: IconName | undefined;
  helper?: string | undefined;
  /** Shown in place of the helper and announced. */
  error?: string | undefined;
  /** Control at the end of the field, for example an IconButton. */
  trailing?: ReactNode;
  /** Shows the remaining characters near this limit. Typing past it is allowed; block submitting instead. */
  limit?: number | undefined;
  ref?: ComponentProps<typeof TextInput>['ref'];
}

export function TextField({ label, icon, helper, error, trailing, limit, multiline, onFocus, onBlur, editable = true, ref, ...input }: TextFieldProps) {
  const { colors, radii, typography, fontScale } = useTheme();
  const [focused, setFocused] = useState(false);
  const body = scaleText(typography.body, fontScale);
  useAnnounce(error);
  return (
    <View style={styles.field}>
      {icon ? null : <Text variant="label" accessible={false}>{label}</Text>}
      <View
        style={[
          styles.box,
          {
            borderRadius: radii.md,
            backgroundColor: editable ? colors.surface : colors.surfaceSunken,
            borderColor: error ? colors.danger : focused ? colors.focus : colors.borderStrong,
            borderWidth: focused || error ? 2 : 1.5,
            padding: focused || error ? 0 : 0.5,
          },
        ]}
      >
        {icon ? <View style={styles.lead}><Icon name={icon} size={21} color={colors.inkMuted} /></View> : null}
        <TextInput
          ref={ref}
          accessibilityLabel={label}
          accessibilityHint={error ?? helper}
          placeholderTextColor={colors.inkFaint}
          selectionColor={colors.primary}
          {...input}
          allowFontScaling={false}
          editable={editable}
          multiline={multiline}
          onFocus={(e) => { setFocused(true); onFocus?.(e); }}
          onBlur={(e) => { setFocused(false); onBlur?.(e); }}
          style={[
            body, styles.input, noOutline, icon ? styles.afterIcon : null,
            { color: colors.ink, lineHeight: multiline ? body.lineHeight : undefined },
            multiline ? styles.area : null,
          ]}
        />
        {trailing}
      </View>
      {helper || error || limit !== undefined ? (
        <View style={styles.under}>
          <View style={styles.noteText}><FieldNote helper={helper} error={error} /></View>
          {limit !== undefined ? <CharacterCount value={input.value ?? ''} limit={limit} /> : null}
        </View>
      ) : null}
    </View>
  );
}

/** Several lines, for reports and appeals. To write a letter use `LetterInput`. */
export const TextArea = (props: Omit<TextFieldProps, 'multiline'>) => <TextField {...props} multiline />;

export interface LetterInputProps extends Omit<TextInputProps, 'style' | 'multiline'> {
  stationery: StationeryId;
  /** Spoken name, for example "Your note". */
  label: string;
  /** `question` uses the larger question type. */
  variant?: 'letter' | 'question';
  ref?: ComponentProps<typeof TextInput>['ref'];
}

/** Writing straight onto the paper: put it inside `LetterPaper`. No box, no label, only words. */
export function LetterInput({ stationery, label, variant = 'letter', ref, ...input }: LetterInputProps) {
  const t = useTheme();
  const s = t.stationery(stationery);
  return (
    <TextInput
      ref={ref}
      accessibilityLabel={label}
      placeholderTextColor={s.inkMuted}
      selectionColor={s.accent}
      scrollEnabled={false}
      {...input}
      allowFontScaling={false}
      multiline
      style={[scaleText(t.typography[variant], t.fontScale, maxFontScale[variant]), styles.letter, noOutline, { color: s.ink }]}
    />
  );
}

/** The box shows focus; the browser preview should not add its own. */
const noOutline = Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : null;

const styles = StyleSheet.create({
  field: { gap: 7 },
  box: { flexDirection: 'row', alignItems: 'center', minHeight: 54 },
  input: { flex: 1, minWidth: 0, paddingHorizontal: 15, paddingVertical: 13, minHeight: 50 },
  lead: { paddingLeft: 14 },
  afterIcon: { paddingLeft: 10 },
  area: { minHeight: 128, textAlignVertical: 'top' },
  under: { flexDirection: 'row', gap: 12, justifyContent: 'space-between' },
  helper: { paddingHorizontal: 2 },
  note: { flexDirection: 'row', gap: 6, alignItems: 'flex-start' },
  noteIcon: { paddingTop: 1 },
  noteText: { flex: 1 },
  count: { flexDirection: 'row', gap: 5, alignItems: 'center' },
  letter: { minHeight: 180, padding: 0, textAlignVertical: 'top' },
});
