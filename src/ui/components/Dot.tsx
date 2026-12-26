import { StyleSheet, View } from 'react-native';

import { useTheme } from '../theme';

/** "Something here is unopened." Says nothing to a screen reader: whatever it stands beside has it in its name. Never a number, never moving. */
export function Dot({ onIcon = false }: { /** At the upper right of the icon before it, with a rim that keeps the two apart. */ onIcon?: boolean }) {
  const { colors } = useTheme();
  return <View testID="dot" accessible={false} style={[styles.dot, { backgroundColor: colors.primary }, onIcon ? [styles.onIcon, { borderColor: colors.surface }] : null]} />;
}

const styles = StyleSheet.create({
  dot: { width: 8, height: 8, borderRadius: 4 },
  onIcon: { position: 'absolute', top: -3, right: -5, width: 11, height: 11, borderRadius: 5.5, borderWidth: 1.5 },
});
