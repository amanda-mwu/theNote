import type { StyleProp, ViewStyle } from 'react-native';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { Icon, type IconName } from '../../art';
import { TOUCH, useTheme } from '../theme';
import { Tap } from './Tap';
import { Text } from './Text';

export type ButtonVariant = 'primary' | 'secondary' | 'quiet' | 'danger';

export interface ButtonProps {
  label: string;
  onPress: () => void;
  /** Default `primary`. Use one primary per screen. */
  variant?: ButtonVariant;
  icon?: IconName | undefined;
  loading?: boolean | undefined;
  disabled?: boolean | undefined;
  /** `inline` hugs its label; `block` (default) fills the width. */
  size?: 'block' | 'inline';
  accessibilityLabel?: string | undefined;
  accessibilityHint?: string | undefined;
  testID?: string | undefined;
  style?: StyleProp<ViewStyle>;
}

export function Button({
  label, onPress, variant = 'primary', icon, loading = false, disabled = false, size = 'block',
  accessibilityLabel, accessibilityHint, testID, style,
}: ButtonProps) {
  const { colors, radii } = useTheme();
  const off = disabled && !loading;
  const look = {
    primary: { bg: colors.primary, down: colors.primaryPressed, ink: colors.onPrimary, line: 'transparent' },
    danger: { bg: colors.danger, down: colors.dangerPressed, ink: colors.onDanger, line: 'transparent' },
    secondary: { bg: colors.surface, down: colors.surfacePressed, ink: colors.ink, line: colors.borderStrong },
    quiet: { bg: 'transparent', down: colors.surfacePressed, ink: colors.primary, line: 'transparent' },
  }[variant];
  const filled = variant === 'primary' || variant === 'danger';
  const ink = off ? colors.inkFaint : look.ink;
  return (
    <Tap
      onPress={onPress}
      disabled={disabled || loading}
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: disabled || loading, busy: loading }}
      testID={testID}
      style={[
        styles.base,
        size === 'inline' ? styles.inline : null,
        { borderRadius: radii.md, backgroundColor: off && variant !== 'quiet' ? colors.surfaceSunken : look.bg, borderColor: off && variant !== 'quiet' ? colors.border : look.line },
        style,
      ]}
      pressedStyle={{ backgroundColor: look.down }}
    >
      {filled && !off ? <View style={[styles.press, { borderColor: colors.pressLine, borderRadius: radii.md - 4 }]} /> : null}
      {loading ? <ActivityIndicator size="small" color={ink} /> : icon ? <Icon name={icon} color={ink} size={21} /> : null}
      <Text variant="bodyStrong" color={ink} align="center" style={styles.label}>{label}</Text>
    </Tap>
  );
}

export interface IconButtonProps {
  icon: IconName;
  /** Spoken name; required because there is no visible text. */
  label: string;
  onPress: () => void;
  color?: string | undefined;
  /** Soft fill inside the icon and a filled background: the "on" state. */
  selected?: boolean | undefined;
  disabled?: boolean | undefined;
  /** `plain` (default) or `soft` for a button that floats on artwork. */
  variant?: 'plain' | 'soft';
  size?: number;
  testID?: string | undefined;
}

export function IconButton({ icon, label, onPress, color, selected, disabled = false, variant = 'plain', size = 24, testID }: IconButtonProps) {
  const { colors } = useTheme();
  const ink = disabled ? colors.inkFaint : color ?? (selected ? colors.primary : colors.ink);
  return (
    <Tap
      onPress={onPress}
      disabled={disabled}
      accessibilityLabel={label}
      accessibilityState={selected === undefined ? { disabled } : { disabled, selected }}
      testID={testID}
      style={[
        styles.icon,
        variant === 'soft' ? { backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1 } : null,
        selected ? { backgroundColor: colors.primarySoft } : null,
      ]}
      pressedStyle={{ backgroundColor: color ? 'rgba(128, 104, 118, 0.22)' : colors.surfacePressed }}
    >
      <Icon name={icon} color={ink} size={size} tint={selected ? colors.surface : undefined} />
    </Tap>
  );
}

const styles = StyleSheet.create({
  base: { minHeight: 54, paddingHorizontal: 20, paddingVertical: 12, borderWidth: 1.5, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 9 },
  inline: { minHeight: TOUCH, paddingHorizontal: 16, paddingVertical: 9, alignSelf: 'flex-start' },
  press: { position: 'absolute', top: 2.5, bottom: 2.5, left: 2.5, right: 2.5, borderWidth: 1, pointerEvents: 'none' },
  label: { flexShrink: 1 },
  icon: { width: TOUCH, height: TOUCH, borderRadius: TOUCH / 2, alignItems: 'center', justifyContent: 'center' },
});
