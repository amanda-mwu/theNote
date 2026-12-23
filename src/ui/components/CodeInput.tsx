import { useEffect, useState } from 'react';
import { AccessibilityInfo, Platform, StyleSheet, TextInput, View } from 'react-native';
import { Icon } from '../../art';
import { useTheme } from '../theme';
import { Text } from './Text';

export interface CodeInputProps {
  value: string;
  onChange: (code: string) => void;
  /** The code comes by email: let the phone suggest it. Default true. */
  emailed?: boolean;
  /** Called once when the last digit arrives, typed, pasted or autofilled. */
  onComplete?: ((code: string) => void) | undefined;
  /** Default 6. */
  length?: number;
  label?: string;
  error?: string | undefined;
  disabled?: boolean;
  autoFocus?: boolean;
}

/** One real text field lies invisibly over the cells, so paste, autofill and screen readers behave normally. */
export function CodeInput({
  value, onChange, emailed = true, onComplete, length = 6, label = 'Code from the email', error, disabled = false, autoFocus = false,
}: CodeInputProps) {
  const { colors, radii, fonts } = useTheme();
  const [focused, setFocused] = useState(false);
  useEffect(() => {
    if (error && Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility(error);
  }, [error]);
  const change = (text: string) => {
    const code = text.replace(/\D/g, '').slice(0, length);
    if (code === value) return;
    onChange(code);
    if (code.length === length) onComplete?.(code);
  };
  return (
    <View style={styles.wrap}>
      <Text variant="label" accessible={false}>{label}</Text>
      <View style={styles.cells}>
        {Array.from({ length }, (_, i) => {
          const here = focused && i === Math.min(value.length, length - 1);
          return (
            <View
              key={i} accessible={false} importantForAccessibility="no-hide-descendants"
              style={[styles.cell, {
                borderRadius: radii.sm, backgroundColor: disabled ? colors.surfaceSunken : colors.surface,
                borderColor: error ? colors.danger : here ? colors.focus : colors.borderStrong, borderWidth: here || error ? 2.5 : 1.5,
              }]}
            >
              <Text maxFontSizeMultiplier={1.4} style={[styles.digit, { fontFamily: fonts.headingMedium }]}>{value[i] ?? ''}</Text>
            </View>
          );
        })}
        <TextInput
          value={value} onChangeText={change} editable={!disabled} autoFocus={autoFocus}
          accessibilityLabel={`${label}, ${length} digits`} accessibilityHint={error}
          keyboardType="number-pad" inputMode="numeric" textContentType={emailed ? 'oneTimeCode' : 'none'} autoComplete={emailed ? 'one-time-code' : 'off'}
          autoCorrect={false} caretHidden selectionColor="transparent"
          onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
          style={styles.input}
        />
      </View>
      {error ? (
        <View style={styles.error} accessibilityLiveRegion="assertive">
          <Icon name="warning" size={18} color={colors.danger} /><Text variant="caption" tone="danger" style={styles.errorText}>{error}</Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 8, alignSelf: 'stretch' },
  cells: { flexDirection: 'row', gap: 7, maxWidth: 380 },
  cell: { flex: 1, height: 62, alignItems: 'center', justifyContent: 'center' },
  digit: { fontSize: 26, lineHeight: 32 },
  input: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, color: 'transparent', backgroundColor: 'transparent', opacity: Platform.OS === 'web' ? 0 : 1, fontSize: 1, padding: 0 },
  error: { flexDirection: 'row', gap: 6 },
  errorText: { flex: 1 },
});
