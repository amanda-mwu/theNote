import type { MailboxPort } from '@/state/mailbox';

import { MailboxWidget } from '../../../modules/mailbox-widget';

export const mailbox: MailboxPort = {
  show(record, mayCheck) {
    MailboxWidget?.allowChecks?.(mayCheck);
    MailboxWidget?.show(record);
  },
  clear: () => MailboxWidget?.clear(),
};

/** Whether the home screen can be asked to put the mailbox up. Otherwise the person does it from the list of widgets. */
export const canPinMailbox = (): boolean => MailboxWidget?.canPin?.() ?? false;
export const pinMailbox = (): void => MailboxWidget?.pin?.();
