import { actions } from '@/data';
import { ConfirmDialog, useToast } from '@/ui/components';

import { Problem } from '../settings/parts';
import { useTask } from '../settings/useTask';

export interface BoundaryDialogProps {
  /** User id. For blocking also the id of an incoming request. */
  id: string;
  name: string;
  visible: boolean;
  onClose: () => void;
  onDone?: (() => void) | undefined;
}

const LETTERS_STAY = 'Letters you already have stay with both of you until each of you deletes them.';

export function BlockDialog({ id, name, visible, onClose, onDone }: BoundaryDialogProps) {
  const toast = useToast();
  const { run, busy, error, clear } = useTask();
  const close = () => {
    clear();
    onClose();
  };
  return (
    <ConfirmDialog
      visible={visible}
      title={`Block ${name}?`}
      message={`${name} can’t write to you or send you requests anymore, and you can’t write to them. We don’t tell them they were blocked. ${LETTERS_STAY}`}
      confirmLabel={`Block ${name}`}
      tone="danger"
      loading={busy}
      onCancel={close}
      onConfirm={() =>
        run(async () => {
          await actions.blockUser(id);
          close();
          toast.show({ message: `${name} is blocked. You can undo this in Settings, under Privacy.`, tone: 'success' });
          onDone?.();
        })
      }
    >
      <Problem message={error} />
    </ConfirmDialog>
  );
}

/** `id` is the connection's id. */
export function RemoveDialog({ id, name, visible, onClose, onDone }: BoundaryDialogProps) {
  const toast = useToast();
  const { run, busy, error, clear } = useTask();
  const close = () => {
    clear();
    onClose();
  };
  return (
    <ConfirmDialog
      visible={visible}
      title={`Remove ${name}?`}
      message={`You and ${name} won’t be able to write to each other. We don’t send them a message about it, but they can see that you’re not connected. ${LETTERS_STAY} You can connect again later.`}
      confirmLabel="Remove connection"
      tone="danger"
      loading={busy}
      onCancel={close}
      onConfirm={() =>
        run(async () => {
          await actions.removeConnection(id);
          close();
          toast.show({ message: `You and ${name} are no longer connected.` });
          onDone?.();
        })
      }
    >
      <Problem message={error} />
    </ConfirmDialog>
  );
}
