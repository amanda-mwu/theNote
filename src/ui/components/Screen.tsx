import type { ReactElement, ReactNode } from 'react';
import { KeyboardAvoidingView, ScrollView, StyleSheet, View, type RefreshControlProps, type StyleProp, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MAX_CONTENT_WIDTH, maxFontScale, scaleText, TOUCH, useTheme } from '../theme';
import { IconButton } from './Button';
import { Text } from './Text';

export interface ScreenProps {
  children: ReactNode;
  /** Usually `<Header />`. Stays in place while the content scrolls. */
  header?: ReactNode;
  /** Main action; stays above the keyboard. */
  footer?: ReactNode;
  /** Off for screens that hold a FlatList. */
  scroll?: boolean;
  /** Off when content needs the full width. */
  padded?: boolean;
  /** Centres short content vertically. */
  centered?: boolean;
  /** Set on tab screens: the tab bar already covers the bottom inset. */
  insideTabs?: boolean;
  maxWidth?: number;
  background?: string | undefined;
  refreshControl?: ReactElement<RefreshControlProps> | undefined;
  contentStyle?: StyleProp<ViewStyle>;
  testID?: string | undefined;
}

export function Screen({
  children, header, footer, scroll = true, padded = true, centered = false, insideTabs = false,
  maxWidth = MAX_CONTENT_WIDTH, background, refreshControl, contentStyle, testID,
}: ScreenProps) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const bottom = insideTabs ? 0 : insets.bottom;
  const inner: StyleProp<ViewStyle> = [
    styles.inner, { maxWidth }, padded ? styles.padded : null, centered ? styles.centered : null,
    footer ? null : { paddingBottom: bottom + (padded ? 28 : 0) }, contentStyle,
  ];
  return (
    <KeyboardAvoidingView
      behavior="padding" testID={testID}
      style={[styles.fill, { backgroundColor: background ?? colors.background, paddingTop: insets.top, paddingLeft: insets.left, paddingRight: insets.right }]}
    >
      {header ? <View style={[styles.inner, { maxWidth }]}>{header}</View> : null}
      {scroll ? (
        <ScrollView
          style={styles.fill} contentContainerStyle={styles.grow}
          keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive" refreshControl={refreshControl}
        >
          <View style={[styles.growInner, inner]}>{children}</View>
        </ScrollView>
      ) : <View style={[styles.fill, inner]}>{children}</View>}
      {footer ? (
        <View style={[styles.footer, { borderTopColor: colors.border, backgroundColor: background ?? colors.background, paddingBottom: Math.max(bottom, 14) }]}>
          <View style={[styles.inner, styles.footerInner, { maxWidth }]}>{footer}</View>
        </View>
      ) : null}
    </KeyboardAvoidingView>
  );
}

export interface HeaderProps {
  title?: string | undefined;
  subtitle?: string | undefined;
  onBack?: (() => void) | undefined;
  /** For screens presented as a modal. */
  onClose?: (() => void) | undefined;
  /** One or two IconButtons. */
  actions?: ReactNode;
  /** Root screens: larger title, no back button. */
  large?: boolean;
}

export function Header({ title, subtitle, onBack, onClose, actions, large = false }: HeaderProps) {
  const { largeText, fontScale, typography } = useTheme();
  // Root screens: the first line of the title sits level with the buttons and never moves between tabs.
  const drop = Math.max(0, (TOUCH - scaleText(typography.title, fontScale, maxFontScale.title).lineHeight) / 2);
  const words = title ? (
    <View style={[styles.fill, styles.headWords, large ? { paddingTop: drop } : null]}>
      <Text variant={large ? 'title' : 'heading'} accessibilityRole="header">{title}</Text>
      {subtitle ? <Text variant="caption" tone="muted" style={large ? styles.tagline : null}>{subtitle}</Text> : null}
    </View>
  ) : <View style={styles.fill} />;
  const lead = onBack ? <IconButton icon="back" label="Back" onPress={onBack} /> : onClose ? <IconButton icon="close" label="Close" onPress={onClose} /> : null;
  // At large text a long title gets the full width under the buttons.
  if (largeText && lead && title) {
    return (
      <View style={styles.headStack}>
        <View style={styles.headRow}>{lead}<View style={styles.fill} />{actions}</View>
        <View style={styles.headUnder}>{words}</View>
      </View>
    );
  }
  return <View style={[styles.headRow, styles.headPad, lead ? null : styles.headPlain, large ? styles.headLarge : null]}>{lead}{words}{actions}</View>;
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  grow: { flexGrow: 1 },
  growInner: { flexGrow: 1 },
  inner: { width: '100%', alignSelf: 'center' },
  padded: { paddingHorizontal: 16, paddingTop: 8, gap: 16 },
  centered: { justifyContent: 'center' },
  footer: { borderTopWidth: 1, paddingTop: 12 },
  footerInner: { paddingHorizontal: 16, gap: 6 },
  headStack: { paddingHorizontal: 6, paddingTop: 4, paddingBottom: 6 },
  headRow: { flexDirection: 'row', alignItems: 'center', minHeight: TOUCH + 8 },
  headPad: { paddingHorizontal: 6, paddingVertical: 4, gap: 4 },
  headPlain: { paddingLeft: 16 },
  headLarge: { alignItems: 'flex-start', paddingVertical: 8 },
  tagline: { paddingTop: 2 },
  headWords: { minWidth: 0 },
  headUnder: { flexDirection: 'row', paddingHorizontal: 10 },
});
