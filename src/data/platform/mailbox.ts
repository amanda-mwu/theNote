import type { MailboxPort } from '@/state/mailbox';

import { MailboxWidget } from '../../../modules/mailbox-widget';

const { lookState, allowLooks } = MailboxWidget ?? {};

export const mailbox: MailboxPort = {
  show(record, mayCheck, mayAsk) {
    // Android takes nothing but the record.
    if (lookState) return MailboxWidget?.show(record, mayAsk);
    MailboxWidget?.allowChecks?.(mayCheck);
    MailboxWidget?.show(record);
  },
  clear: () => MailboxWidget?.clear(),
  ...(lookState && allowLooks && { looks: { state: async () => ({ session: null, key: null, record: null, ...(await lookState()) }), allow: allowLooks } }),
};

/** Whether the home screen can be asked to put the mailbox up. Otherwise the person does it from the list of widgets. */
export const canPinMailbox = (): boolean => MailboxWidget?.canPin?.() ?? false;
export const pinMailbox = (): void => MailboxWidget?.pin?.();
