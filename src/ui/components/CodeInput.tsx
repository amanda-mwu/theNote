import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { Platform, StyleSheet, TextInput, View } from 'react-native';
import { Icon } from '../../art';
import { EMAIL_CODE_LENGTH } from '../../domain/limits';
import { useTheme } from '../theme';
import { useTyped } from '../typed';
import { useAnnounce } from './announce';
import { Text } from './Text';

export interface CodeInputProps {
  value: string;
  onChange: (code: string) => void;
  /** The code comes by email: let the phone suggest it. Default true. */
  emailed?: boolean;
  /** Called once when the last digit arrives, typed, pasted or autofilled. */
  onComplete?: ((code: string) => void) | undefined;
  /** Default `EMAIL_CODE_LENGTH`. */
  length?: number;
  label?: string;
  error?: string | undefined;
  disabled?: boolean;
  /** On mount, and again whenever it was disabled for a while: after a wrong code, or when a new one was sent. */
  autoFocus?: boolean;
}

/**
 * One real text field lies invisibly over the cells, so paste, autofill and screen readers behave normally. While disabled it ignores
 * typing instead of being locked: Android takes the focus from a locked field, and does so too late to give it back.
 */
export function CodeInput({
  value, onChange, emailed = true, onComplete, length = EMAIL_CODE_LENGTH, label = 'Code from the email', error, disabled = false, autoFocus = false,
}: CodeInputProps) {
  const { colors, radii, fonts } = useTheme();
  const [focused, setFocused] = useState(false);
  useAnnounce(error);
  const typed = useTyped(value);
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  const wasDisabled = useRef(false);
  useEffect(() => {
    if (wasDisabled.current && !disabled && autoFocus) input.current?.focus();
    wasDisabled.current = disabled;
  }, [disabled, autoFocus]);
  const change = (text: string) => {
    const code = text.replace(/\D/g, '').slice(0, length);
    if (disabled || code === value) return;
    typed();
    onChange(code);
    if (code.length === length) onComplete?.(code);
  };
  return (
    <View style={styles.wrap}>
      <Text variant="label" accessible={false}>{label}</Text>
      {/* Eight cells have to fit on 320 px at the largest text, so they stand closer, in two groups. */}
      <View style={[styles.cells, length > 6 ? styles.many : null]}>
        {Array.from({ length }, (_, i) => {
          const here = focused && i === Math.min(value.length, length - 1);
          return (
            <View
              key={i} accessible={false} importantForAccessibility="no-hide-descendants"
              style={[styles.cell, length > 6 && i === length / 2 ? styles.half : null, {
                borderRadius: radii.sm, backgroundColor: disabled ? colors.surfaceSunken : colors.surface,
                borderColor: error ? colors.danger : here ? colors.focus : colors.borderStrong, borderWidth: here || error ? 2.5 : 1.5,
              }]}
            >
              <Text maxFontSizeMultiplier={1.4} style={[styles.digit, { fontFamily: fonts.headingMedium }]}>{value[i] ?? ''}</Text>
            </View>
          );
        })}
        <TextInput
          ref={input} value={value} onChangeText={change} autoFocus={autoFocus} accessibilityState={{ disabled }}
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
  many: { gap: 4 },
  half: { marginLeft: 8 },
  cell: { flex: 1, height: 62, alignItems: 'center', justifyContent: 'center' },
  digit: { fontSize: 26, lineHeight: 32 },
  input: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, color: 'transparent', backgroundColor: 'transparent', opacity: Platform.OS === 'web' ? 0 : 1, fontSize: 1, padding: 0 },
  error: { flexDirection: 'row', gap: 6 },
  errorText: { flex: 1 },
});
