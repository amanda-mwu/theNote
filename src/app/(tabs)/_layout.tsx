import { useRouter } from 'expo-router';
import { Tabs, type BottomTabBarProps } from 'expo-router/js-tabs';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon, type IconName } from '@/art';
import { useSyncStatus, useUnopened } from '@/data';
import { usePeople } from '@/features/letters/people';
import { Dot, Tap, Text, useAnnounce } from '@/ui/components';
import { routes } from '@/ui/routes';
import { MAX_CONTENT_WIDTH, useTheme } from '@/ui/theme';

const TABS = [
  { name: 'index', label: 'Notes', icon: 'note' },
  { name: 'questions', label: 'Questions', icon: 'questions' },
  { name: 'archive', label: 'Archive', icon: 'archive' },
  { name: 'people', label: 'People', icon: 'people' },
] as const satisfies readonly { name: string; label: string; icon: IconName }[];

export default function TabsLayout() {
  return (
    <Tabs screenOptions={{ headerShown: false }} tabBar={(props) => <TabBar {...props} />}>
      {TABS.map((tab) => <Tabs.Screen key={tab.name} name={tab.name} options={{ title: tab.label }} />)}
    </Tabs>
  );
}

function TabBar({ state, emitter, navigateToTab }: BottomTabBarProps) {
  const { colors, shadows } = useTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const router = useRouter();
  const current = state.routes[state.index]?.name;
  const unopened = useUnopened(usePeople().hushed);
  const what = [unopened.questions ? 'question' : '', unopened.answers ? 'answer' : ''].filter(Boolean).join(' and ');
  const inside: Partial<Record<(typeof TABS)[number]['name'], string>> = {
    ...(unopened.notes ? { index: 'unopened note inside' } : {}),
    ...(what ? { questions: `unopened ${what} inside` } : {}),
  };
  // Every tab shows its own line about it; here it is said once.
  useAnnounce(useSyncStatus().online ? undefined : 'You are offline.');

  const tab = ({ name, label, icon }: (typeof TABS)[number]) => {
    const on = name === current;
    const dot = inside[name];
    const press = () => {
      const target = state.routes.find((r) => r.name === name);
      if (!target) return;
      const event = emitter.emit({ type: 'tabPress', target: target.key, canPreventDefault: true });
      if (!on && !event.defaultPrevented) navigateToTab(target.key);
    };
    return (
      <Tap
        key={name} onPress={press} accessibilityRole="tab" accessibilityLabel={dot ? `${label}, ${dot}` : label} accessibilityState={{ selected: on }}
        accessibilityShowsLargeContentViewer accessibilityLargeContentTitle={label}
        style={styles.tab} pressedStyle={{ backgroundColor: colors.surfacePressed }}
      >
        {on ? <View style={[styles.current, { backgroundColor: colors.primary }]} /> : null}
        <View>
          <Icon name={icon} size={25} color={on ? colors.primary : colors.inkMuted} tint={on ? colors.primarySoft : undefined} />
          {dot ? <Dot onIcon /> : null}
        </View>
        {/* Five targets share the width of a phone, so the words stop growing early and the icons grow instead. */}
        <Text
          variant="overline" color={on ? colors.primary : colors.inkMuted} numberOfLines={1} maxFontSizeMultiplier={width < 360 ? 1 : 1.1} style={styles.label}
        >
          {label}
        </Text>
      </Tap>
    );
  };

  return (
    <View
      accessibilityRole="tablist"
      style={[styles.bar, {
        backgroundColor: colors.surface, borderTopColor: colors.border, paddingBottom: Math.max(insets.bottom, 6),
        paddingLeft: insets.left, paddingRight: insets.right,
      }]}
    >
      <View style={styles.row}>
        {TABS.slice(0, 2).map(tab)}
        <View style={[styles.tab, styles.middle]}>
          <Tap
            onPress={() => router.push(routes.write())} accessibilityLabel="Write"
            accessibilityHint="Starts a new note or question"
            accessibilityShowsLargeContentViewer accessibilityLargeContentTitle="Write"
            style={[styles.write, { backgroundColor: colors.primary, borderColor: colors.surface, boxShadow: shadows.raised }]}
            pressedStyle={{ backgroundColor: colors.primaryPressed }}
          >
            <Icon name="write" size={28} color={colors.onPrimary} />
          </Tap>
        </View>
        {TABS.slice(2).map(tab)}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { borderTopWidth: 1, alignItems: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', width: '100%', maxWidth: MAX_CONTENT_WIDTH },
  tab: { flex: 1, minWidth: 0, minHeight: 60, paddingTop: 7, paddingBottom: 3, alignItems: 'center', justifyContent: 'center', gap: 2, borderRadius: 14 },
  current: { position: 'absolute', top: 0, width: 28, height: 3, borderBottomLeftRadius: 3, borderBottomRightRadius: 3 },
  label: { letterSpacing: 0 },
  // Hangs from the top of the bar, so it rises above it by the same amount at every text size.
  middle: { alignSelf: 'stretch', paddingTop: 0, justifyContent: 'flex-start' },
  // The rim in the colour of the bar keeps it apart from the letters that pass behind it.
  write: { width: 68, height: 68, borderRadius: 34, borderWidth: 4, marginTop: -16, alignItems: 'center', justifyContent: 'center' },
});
