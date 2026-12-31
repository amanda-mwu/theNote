import { requireOptionalNativeModule } from 'expo';

/** What is on the home screen of an iPhone now. */
export interface LookState {
  onHomeScreen: boolean;
  /** The sign-in the key belongs to; null without a key. */
  session: string | null;
  key: string | null;
  /** The record that lies there, whatever the widget heard since. */
  record: string | null;
  /** Whether the widget may ask as long as this record lies there. */
  ask: boolean;
}

/** See docs/WIDGET.md. */
interface MailboxWidgetModule {
  /** `ask`, iPhone only: whether the widget may ask the server itself while the app is closed. */
  show(record: string, ask?: boolean): void;
  clear(): void;
  /** iPhone only. */
  lookState?(): Promise<Partial<LookState> & Pick<LookState, 'onHomeScreen' | 'ask'>>;
  /** iPhone only. Stores the key with which the widget may look. Throws if nobody is signed in. */
  allowLooks?(key: string, session: string): void;
  /** The rest is for Android only. Whether the app may be woken a few times a day to look for new letters. */
  allowChecks?(allowed: boolean): void;
  canPin?(): boolean;
  pin?(): void;
}

/** Null in an app that was built without it: the app works, the home screen has no mailbox. */
export const MailboxWidget = requireOptionalNativeModule<MailboxWidgetModule>('MailboxWidget');
