import type { ReminderPort } from '../reminders';
import { assertWeb } from './webOnly';

assertWeb();

/** The browser preview has no local reminders. */
export const reminders: ReminderPort = {
  permission: async () => 'denied',
  request: async () => 'denied',
  schedule: async () => undefined,
  cancel: async () => undefined,
};
