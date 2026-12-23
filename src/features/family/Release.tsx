import { useState } from 'react';

import { actions } from '@/data';
import type { Child } from '@/domain/types';
import { ConfirmDialog, ListRow, useToast } from '@/ui/components';

import { Problem, Rows, Section } from '../settings/parts';
import { useTask } from '../settings/useTask';

interface ReleaseDialogProps {
  id: string;
  name: string;
  visible: boolean;
  /** Whether this guardian can still get a copy of what the child wrote. */
  canExport: boolean;
  onClose: () => void;
  onDone?: () => void;
}

export function ReleaseDialog({ id, name, visible, canExport, onClose, onDone }: ReleaseDialogProps) {
  const toast = useToast();
  const { run, busy, error, clear } = useTask();
  const close = () => {
    clear();
    onClose();
  };
  return (
    <ConfirmDialog
      visible={visible} title={`Release ${name}’s account?`}
      message={`Another parent or guardian can then give permission and look after it, if ${name} agrees. You won’t be able to manage it, get a copy or delete it anymore.${
        canExport ? ' If you want a copy, get it first.' : ''
      } If nobody gives permission in time, we still delete the account 30 days after your permission ended.`}
      confirmLabel="Release account" tone="danger" loading={busy} onCancel={close}
      onConfirm={() =>
        run(async () => {
          await actions.childRelease(id);
          close();
          toast.show({ message: `Done. Another guardian can look after ${name}’s account now.` });
          onDone?.();
        })
      }
    >
      <Problem message={error} />
    </ConfirmDialog>
  );
}

/** For a guardian whose own account is paused or resting, who cannot open the family screens. */
export function ReleaseSection({ items }: { items: Child[] }) {
  const [chosen, setChosen] = useState<{ id: string; name: string }>();
  const [asking, setAsking] = useState(false);
  // Only a child who has joined, after the permission ended. The server allows nothing else.
  const waiting = items.flatMap((c) => (c.child_id && c.status === 'consent_revoked' ? [{ id: c.child_id, name: c.display_name }] : []));
  if (waiting.length === 0) return null;
  return (
    <Section title="Family" subtitle="Your permission has ended. You can let another parent or guardian take over.">
      <Rows>
        {waiting.map((child) => (
          <ListRow
            key={child.id} title={`Release ${child.name}’s account`} subtitle="So another parent or guardian can look after it" icon="people"
            onPress={() => {
              setChosen(child);
              setAsking(true);
            }}
          />
        ))}
      </Rows>
      {chosen ? <ReleaseDialog key={chosen.id} {...chosen} visible={asking} canExport={false} onClose={() => setAsking(false)} /> : null}
    </Section>
  );
}
