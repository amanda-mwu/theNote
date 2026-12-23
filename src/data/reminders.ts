/** Local notifications of the operating system. Implemented in `platform/notifications`. */
export interface ReminderPort {
  permission(): Promise<'granted' | 'denied' | 'undetermined'>;
  request(): Promise<'granted' | 'denied' | 'undetermined'>;
  /** Replaces any earlier schedule. */
  schedule(hour: number, minute: number): Promise<void>;
  cancel(): Promise<void>;
}

/** Shown on the lock screen, so it never mentions people or says that anything is waiting. */
export const REMINDER_TEXT = { title: 'The Note', body: 'Your mailbox is here, if you feel like a look.' } as const;

export const REMINDER_DEFAULT = { enabled: false, hour: 19, minute: 0 } as const;
