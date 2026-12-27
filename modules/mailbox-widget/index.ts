import { requireOptionalNativeModule } from 'expo';

/** See docs/WIDGET.md. */
interface MailboxWidgetModule {
  show(record: string): void;
  clear(): void;
  /** The rest is for Android only. Whether the app may be woken a few times a day to look for new letters. */
  allowChecks?(allowed: boolean): void;
  canPin?(): boolean;
  pin?(): void;
}

/** Null in an app that was built without it: the app works, the home screen has no mailbox. */
export const MailboxWidget = requireOptionalNativeModule<MailboxWidgetModule>('MailboxWidget');
