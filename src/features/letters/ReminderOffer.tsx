import { useRouter } from 'expo-router';
import { useEffect } from 'react';
import { create } from 'zustand';

import { keychain, REMINDER_TEXT, useArchive, useReminder } from '@/data';
import { Banner } from '@/ui/components';
import { routes } from '@/ui/routes';

const KEY = 'thenote.reminderOffered';
const OPENED = { direction: 'received', opened: true } as const;

/** Whether this phone still has the offer to make. Unknown, and so silent, until the storage answered. */
const useOffer = create<{ open: boolean }>(() => ({ open: false }));

/** Also when the person has seen the settings page: then they know about the reminder. */
export function endReminderOffer() {
  useOffer.setState({ open: false });
  keychain.set(KEY, '1').catch(() => undefined);
}

/** Offered once, after the first letter was opened. Nothing is switched on here. */
export function ReminderOffer() {
  const router = useRouter();
  const reminder = useReminder();
  const { open } = useOffer();
  const opened = useArchive('', OPENED).items?.length ?? 0;
  useEffect(() => {
    keychain.get(KEY).then((ended) => useOffer.setState({ open: ended === null }), () => undefined);
  }, []);
  if (!open || opened === 0 || !reminder || reminder.enabled) return null;
  return (
    <Banner
      icon="bell" title="Letters arrive without a sound" message={`If you like, your phone can say this once a day: “${REMINDER_TEXT.body}”`}
      action={{ label: 'Choose a time', onPress: () => router.push(routes.settingsPage('notifications')) }} onDismiss={endReminderOffer}
    />
  );
}
