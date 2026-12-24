import { useState, type ReactNode } from 'react';
import { Platform, Pressable, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';
import { useTheme } from '../theme';

export interface TapProps extends Omit<PressableProps, 'style' | 'children'> {
  children?: ReactNode;
  style?: StyleProp<ViewStyle>;
  /** Added while pressed. */
  pressedStyle?: StyleProp<ViewStyle>;
  /** `inside` for what fills a card, which would cut off a focus ring around it. Default `outside`. */
  ring?: 'inside' | 'outside';
}

/** Phones only focus from a keyboard or switch. A browser also does on click, where a ring is noise. */
const byPointer = (target: unknown): boolean =>
  Platform.OS === 'web' && !(target as { matches?: (s: string) => boolean }).matches?.(':focus-visible');

/** Pressable with the shared focus ring for keyboards and switch access. */
export function Tap({ children, style, pressedStyle, ring = 'outside', disabled, onFocus, onBlur, accessibilityState, ...rest }: TapProps) {
  const { colors } = useTheme();
  const [focused, setFocused] = useState(false);
  const state = { disabled: !!disabled, ...accessibilityState };
  return (
    <Pressable
      accessibilityRole="button"
      {...rest}
      disabled={disabled}
      accessibilityState={state}
      // The same again for the browser preview, which only reads the aria names.
      aria-checked={state.checked} aria-selected={state.selected} aria-busy={state.busy} aria-disabled={state.disabled}
      onFocus={(e) => { setFocused(!byPointer(e.target)); onFocus?.(e); }}
      onBlur={(e) => { setFocused(false); onBlur?.(e); }}
      style={({ pressed }) => [
        style,
        pressed ? pressedStyle : null,
        focused ? { outlineColor: colors.focus, outlineWidth: 3, outlineOffset: ring === 'inside' ? -3 : 2, outlineStyle: 'solid' } : null,
      ]}
    >
      {children}
    </Pressable>
  );
}
