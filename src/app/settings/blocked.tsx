import { useState } from 'react';

import { actions, useAccount } from '@/data';
import type { BlockedPerson } from '@/domain/types';
import { formatDate } from '@/features/settings/format';
import { Page, Problem, Rows, WaitingPage } from '@/features/settings/parts';
import { useTask } from '@/features/settings/useTask';
import { Avatar, ConfirmDialog, EmptyState, ListRow, Text, useToast } from '@/ui/components';

const TITLE = 'Blocked people';

export default function BlockedScreen() {
  const account = useAccount();
  const toast = useToast();
  const [person, setPerson] = useState<BlockedPerson>();
  const [asking, setAsking] = useState(false);
  const { run, busy, error, clear } = useTask();
  if (!account) return <WaitingPage title={TITLE} />;
  const name = person?.display_name ?? '';
  return (
    <Page title={TITLE}>
      {account.blocked.length === 0 ? (
        <EmptyState
          illustration="ownTime" title="Nobody is blocked"
          message="You can block someone from their page under People. They aren’t told."
        />
      ) : (
        <>
          <Text tone="muted">They can’t write to you or send you requests, and they aren’t told. Tap someone to unblock them.</Text>
          <Rows>
            {account.blocked.map((b) => (
              <ListRow
                key={b.user_id} title={b.display_name} subtitle={`Blocked on ${formatDate(b.blocked_at)}`}
                leading={<Avatar id={b.avatar} />} accessibilityHint="Opens the option to unblock"
                onPress={() => {
                  clear();
                  setPerson(b);
                  setAsking(true);
                }}
              />
            ))}
          </Rows>
        </>
      )}
      <ConfirmDialog
        visible={asking} title={`Unblock ${name}?`}
        message={`${name} can send you a request again. You won’t be connected unless you both agree.`}
        confirmLabel="Unblock" cancelLabel="Keep blocked" loading={busy}
        onCancel={() => setAsking(false)}
        onConfirm={() =>
          run(async () => {
            if (person) await actions.unblockUser(person.user_id);
            setAsking(false);
            toast.show({ message: `${name} is unblocked.` });
          })
        }
      >
        <Problem message={error} />
      </ConfirmDialog>
    </Page>
  );
}
