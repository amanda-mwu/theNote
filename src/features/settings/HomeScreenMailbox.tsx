import { useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';

import { MailboxArt } from '@/art';
import { actions, canPinMailbox, pinMailbox, useAccount, useMailboxColor } from '@/data';
import { MAILBOX_COLORS } from '@/domain/catalog';
import { Button, MailboxColorPicker, Text } from '@/ui/components';
import { useTheme } from '@/ui/theme';
import { useHaptic } from '@/ui/useRun';

import { Problem, Section } from './parts';
import { useTask } from './useTask';

const HOW = Platform.OS === 'ios'
  ? 'To put it there, hold an empty spot on your home screen, tap Edit, then Add Widget, and look for The Note.'
  : 'To put it there, hold an empty spot on your home screen, choose Widgets, and look for The Note.';

/** The widget: how it looks, how it gets there, and what others can see of it. The theme is the one of the app. */
export function HomeScreenMailbox() {
  const { colors, radii, isDark } = useTheme();
  const color = useMailboxColor();
  const band = useAccount()?.profile.age_band;
  const haptic = useHaptic();
  const { run, error } = useTask();
  const [canPin] = useState(canPinMailbox);
  if (!color) return null;
  const look = isDark ? 'dark' : 'light';
  const name = MAILBOX_COLORS.find((c) => c.id === color)?.name ?? '';
  // The app is not woken for children (src/state/mailbox.ts), nor on an iPhone.
  const wakes = Platform.OS === 'android' && (band === 'teen' || band === 'adult');

  return (
    <Section title="Mailbox for your home screen" subtitle="Its flag goes up when something unopened waits for you.">
      <View accessible accessibilityRole="image" accessibilityLabel={`Preview: ${name} mailbox, empty and with a note`} style={styles.preview}>
        {[false, true].map((note) => (
          <View key={String(note)} style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radii.lg }]}>
            <MailboxArt color={color} look={look} size={132} note={note} />
          </View>
        ))}
      </View>
      <Problem message={error} />
      <MailboxColorPicker
        value={color}
        onChange={(id) => {
          haptic('tap');
          void run(() => actions.setMailboxColor(id));
        }}
      />
      {canPin ? <Button variant="secondary" label="Put it on my home screen" onPress={pinMailbox} /> : null}
      <Text tone="muted">{HOW}</Text>
      <Text tone="muted">
        {wakes ? 'It looks for new letters a few times a day, also while The Note is closed.' : 'It changes whenever you use The Note.'}
        {' '}Whoever sees your home screen can see whether a note, a question or an answer waits, but never from whom, what it says or how many.
      </Text>
    </Section>
  );
}

const styles = StyleSheet.create({
  preview: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 12 },
  card: { borderWidth: 1, padding: 6 },
});
