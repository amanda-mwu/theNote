import { View, StyleSheet } from 'react-native';

import { actions, useAccount } from '@/data';
import { Illustration } from '@/art';
import { STAMPS } from '@/domain/catalog';
import { AlbumPage } from '@/features/stamps/AlbumPage';
import { Page, Problem, WaitingPage } from '@/features/settings/parts';
import { useTask } from '@/features/settings/useTask';
import { Card, Text } from '@/ui/components';
import { useHaptic } from '@/ui/useRun';

const TITLE = 'Stamp book';

const PAGES = [
  { title: 'From the start', stamps: STAMPS.filter((s) => s.givingDays === 0) },
  { title: 'First letters', stamps: STAMPS.filter((s) => s.givingDays > 0 && s.givingDays <= 5) },
  { title: 'Little treasures', stamps: STAMPS.filter((s) => s.givingDays > 5) },
];

export default function StampBookScreen() {
  const account = useAccount();
  const haptic = useHaptic();
  const { run, error } = useTask();
  if (!account) return <WaitingPage title={TITLE} />;

  const days = account.stamps.giving_days;
  const owned = account.stamps.unlocked.map((s) => s.stamp);
  return (
    <Page title={TITLE}>
      <View style={styles.head}>
        <Illustration id="stampBook" width={200} />
        <Text variant="hand" tone="primary" align="center">
          {days === 0 ? 'Your first stamps' : days === 1 ? '1 giving day so far' : `${days} giving days so far`}
        </Text>
        <Text tone="muted" align="center">
          Tap a stamp to make it your favorite. It goes on your letters unless you pick another.
        </Text>
      </View>
      <Problem message={error} />
      <View accessibilityRole="radiogroup" accessibilityLabel="Favorite stamp" style={styles.pages}>
        {PAGES.map((page) => (
          <AlbumPage
            key={page.title} title={page.title} stamps={page.stamps} owned={owned} favorite={account.preferences.stamp}
            onChoose={(stamp) => {
              haptic('tap');
              void run(() => actions.setPreferences({ stamp }));
            }}
          />
        ))}
      </View>
      <Card variant="sunken" style={styles.words}>
        <Text variant="subheading" accessibilityRole="header">How stamps find you</Text>
        <Text>
          A giving day is any day you send a note or a question. The days never have to be in a row. Nothing resets and
          nothing runs out, so take a week or a year off whenever you like.
        </Text>
        <Text>The stamp you pick is on the letter, so a later one shows that you’ve written on many days.</Text>
      </Card>
    </Page>
  );
}

const styles = StyleSheet.create({
  head: { alignItems: 'center', gap: 8 },
  pages: { gap: 18 },
  words: { gap: 6 },
});
