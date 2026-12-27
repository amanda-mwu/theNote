import type { MailboxPort } from '@/state/mailbox';

import { assertWeb } from './webOnly';

assertWeb();

/** A browser has no home screen. */
export const mailbox: MailboxPort = { show: () => undefined, clear: () => undefined };
export const canPinMailbox = () => false;
export const pinMailbox = () => undefined;
