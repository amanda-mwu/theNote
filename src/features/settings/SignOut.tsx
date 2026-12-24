import { useState } from 'react';
import { View } from 'react-native';

import { actions, useDrafts, useOutbox } from '@/data';
import { isUnsent } from '@/features/letters/UnsentItem';
import { ConfirmDialog, ListRow } from '@/ui/components';

import { Problem } from './parts';
import { useTask } from './useTask';

/** What only exists on this device, in words; null when nothing would be lost. */
export function lostWords(unsent: number, drafts: number): string | null {
  const parts = [
    unsent > 0 ? (unsent === 1 ? '1 letter that hasn’t been sent yet' : `${unsent} letters that haven’t been sent yet`) : null,
    drafts > 0 ? (drafts === 1 ? '1 draft' : `${drafts} drafts`) : null,
  ].filter(Boolean);
  return parts.length === 0 ? null : `On this device you have ${parts.join(' and ')}. Signing out deletes them for good.`;
}

/** Signing out takes this page away at once. The second half of a double tap has to end before that: see usePresence. */
const TAP_ENDS_AFTER = 300;

export function SignOutRow() {
  const [asking, setAsking] = useState(false);
  const outbox = useOutbox();
  const drafts = useDrafts();
  const { run, busy, error } = useTask();
  const lost =
    outbox && drafts
      ? lostWords(outbox.filter(isUnsent).length, drafts.length)
      : 'Signing out deletes any drafts and unsent letters on this device for good.';
  return (
    <View>
      <ListRow title="Sign out" icon="signOut" tone="danger" onPress={() => setAsking(true)} />
      <ConfirmDialog
        visible={asking}
        title={lost ? 'Sign out and lose these?' : 'Sign out?'}
        message={`${lost ? `${lost} ` : ''}Your letters are safe and come back when you sign in with your email.`}
        confirmLabel={lost ? 'Sign out anyway' : 'Sign out'}
        cancelLabel="Stay signed in"
        tone={lost ? 'danger' : 'default'}
        loading={busy}
        onCancel={() => setAsking(false)}
        onConfirm={() => run(async () => {
          await new Promise((done) => { setTimeout(done, TAP_ENDS_AFTER); });
          await actions.signOut();
        })}
      >
        <Problem message={error} />
      </ConfirmDialog>
    </View>
  );
}
