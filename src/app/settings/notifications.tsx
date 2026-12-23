import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { AppState, StyleSheet, View } from 'react-native';

import { actions, REMINDER_TEXT, useReminder } from '@/data';
import { endReminderOffer } from '@/features/letters/ReminderOffer';
import { formatTime } from '@/features/settings/format';
import { openPhoneSettings, Page, Problem, Rows, Section, WaitingPage } from '@/features/settings/parts';
import { useTask } from '@/features/settings/useTask';
import { Banner, Button, Card, Chip, IconButton, ListRow, SwitchRow, Text, useToast } from '@/ui/components';
import { routes } from '@/ui/routes';

const STEP = 15;
const DAY = 24 * 60;
const TIMES = [
  { label: 'Morning', minutes: 8 * 60 },
  { label: 'Midday', minutes: 12 * 60 + 30 },
  { label: 'Evening', minutes: 19 * 60 },
  { label: 'Night', minutes: 21 * 60 + 30 },
];
const asTime = (minutes: number) => ({ hour: Math.floor(minutes / 60), minute: minutes % 60 });
const inWords = (minutes: number) => formatTime(asTime(minutes).hour, asTime(minutes).minute);

/** Reads everything again after a visit to the phone's settings, where the permission may have changed. */
export default function NotificationsScreen() {
  const [visit, setVisit] = useState(0);
  const away = useRef(false);
  useEffect(endReminderOffer, []);
  useEffect(() => {
    const listener = AppState.addEventListener('change', (state) => {
      if (state === 'background') away.current = true;
      else if (state === 'active' && away.current) {
        away.current = false;
        setVisit((n) => n + 1);
      }
    });
    return () => listener.remove();
  }, []);
  return <Notifications key={visit} />;
}

function Notifications() {
  const router = useRouter();
  const reminder = useReminder();
  const toast = useToast();
  const { run, busy, error } = useTask();
  const [refused, setRefused] = useState(false);
  const [picked, setPicked] = useState<number>();
  if (!reminder) return <WaitingPage title="Notifications" />;

  const saved = reminder.hour * 60 + reminder.minute;
  const minutes = picked ?? saved;
  const denied = refused || reminder.permission === 'denied';
  const on = reminder.enabled && !denied;

  const save = (enabled: boolean, at: number) =>
    run(async () => {
      const result = await actions.setReminder({ enabled, ...asTime(at) });
      setRefused(result === 'denied');
      if (result === 'denied') return;
      setPicked(undefined);
      if (enabled) toast.show({ message: `We’ll remind you every day at ${inWords(at)}.`, tone: 'success' });
    });

  return (
    <Page title="Notifications">
      <Problem message={error} />
      <Rows>
        <SwitchRow
          title="Daily reminder" icon="bell" value={on} disabled={busy}
          subtitle={`One quiet line a day: “${REMINDER_TEXT.body}”`}
          onValueChange={(enabled) => void save(enabled, minutes)}
        />
      </Rows>
      {denied ? (
        <Banner
          tone="warning" icon="bellOff" title="Your phone doesn’t allow notifications"
          message="To use the reminder, allow notifications for The Note in your phone’s settings. Then come back and turn it on."
          action={{ label: 'Open phone settings', onPress: () => void openPhoneSettings(toast) }}
        />
      ) : null}
      {on ? (
        <Section title="Time">
          <Card style={styles.time}>
            <View
              accessible accessibilityRole="adjustable" accessibilityLabel="Reminder time"
              accessibilityValue={{ text: inWords(minutes) }}
              accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
              onAccessibilityAction={({ nativeEvent }) =>
                setPicked((minutes + (nativeEvent.actionName === 'increment' ? STEP : DAY - STEP)) % DAY)
              }
            >
              <Text variant="title" align="center">{inWords(minutes)}</Text>
            </View>
            <View style={styles.row}>
              <IconButton icon="minus" label="15 minutes earlier" onPress={() => setPicked((minutes + DAY - STEP) % DAY)} />
              <IconButton icon="plus" label="15 minutes later" onPress={() => setPicked((minutes + STEP) % DAY)} />
            </View>
            <View accessibilityRole="radiogroup" accessibilityLabel="Suggested times" style={styles.row}>
              {TIMES.map((t) => (
                <Chip
                  key={t.label} role="radio" label={t.label} selected={t.minutes === minutes}
                  onPress={() => setPicked(t.minutes)}
                />
              ))}
            </View>
            {minutes === saved ? null : (
              <Button label={`Remind me at ${inWords(minutes)}`} loading={busy} onPress={() => save(true, minutes)} />
            )}
          </Card>
        </Section>
      ) : null}
      <Card variant="sunken" style={styles.words}>
        <Text variant="subheading" accessibilityRole="header">That’s the only one</Text>
        <Text>
          We don’t send any other notifications. Not when a letter arrives, and never to say that someone is waiting. Your
          letters are here whenever you feel like looking.
        </Text>
      </Card>
      <Rows>
        <ListRow
          title="One person at a time" icon="bellOff" subtitle="Turn on “Quiet” under “Just for you” on someone’s page, and their letters are kept in a section of their own on Home."
          accessibilityHint="Opens People" onPress={() => router.navigate(routes.people)}
        />
      </Rows>
    </Page>
  );
}

const styles = StyleSheet.create({
  time: { gap: 10 },
  row: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8 },
  words: { gap: 6 },
});
