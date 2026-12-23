import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

import { REMINDER_TEXT, type ReminderPort } from '../reminders';

const ID = 'thenote-daily';
const CHANNEL = 'reminder';

const read = (p: Notifications.NotificationPermissionsStatus) =>
  p.granted ? 'granted' : p.canAskAgain ? 'undetermined' : 'denied';

export const reminders: ReminderPort = {
  permission: async () => read(await Notifications.getPermissionsAsync()),

  async request() {
    // Android 13 only shows the question once a channel exists.
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync(CHANNEL, {
        name: 'Daily reminder',
        // eslint-disable-next-line import/namespace -- exported, but the rule cannot follow it
        importance: Notifications.AndroidImportance.LOW,
        showBadge: false,
      });
    }
    return read(
      await Notifications.requestPermissionsAsync({
        ios: { allowAlert: true, allowBadge: false, allowSound: false },
      }),
    );
  },

  async schedule(hour, minute) {
    await Notifications.cancelScheduledNotificationAsync(ID);
    await Notifications.scheduleNotificationAsync({
      identifier: ID,
      content: { ...REMINDER_TEXT, sound: false },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DAILY, hour, minute, channelId: CHANNEL },
    });
  },

  cancel: () => Notifications.cancelScheduledNotificationAsync(ID),
};
