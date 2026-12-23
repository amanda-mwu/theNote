import { actions } from '@/data';
import { Problem } from '@/features/settings/parts';
import { useTask } from '@/features/settings/useTask';
import { ConfirmDialog, useToast } from '@/ui/components';

export interface BoundaryDialogProps {
  /** User id. For blocking also the id of an incoming request. */
  id: string;
  name: string;
  visible: boolean;
  onClose: () => void;
  onDone?: (() => void) | undefined;
}

const LETTERS_STAY = 'Letters you already have stay with both of you until each of you deletes them.';

export const BlockDialog = (props: BoundaryDialogProps) => (
  <BoundaryDialog
    {...props} title={`Block ${props.name}?`} confirmLabel={`Block ${props.name}`}
    message={`${props.name} can’t write to you or send you requests anymore, and you can’t write to them. We don’t tell them they were blocked. ${LETTERS_STAY}`}
    onConfirm={() => actions.blockUser(props.id)}
    done={{ message: `${props.name} is blocked. You can undo this in Settings, under Privacy.`, tone: 'success' }}
  />
);

/** `id` is the connection's id. */
export const RemoveDialog = (props: BoundaryDialogProps) => (
  <BoundaryDialog
    {...props} title={`Remove ${props.name}?`} confirmLabel="Remove connection"
    message={`You and ${props.name} won’t be able to write to each other. We don’t send them a message about it, but they can see that you’re not connected. ${LETTERS_STAY} You can connect again later.`}
    onConfirm={() => actions.removeConnection(props.id)}
    done={{ message: `You and ${props.name} are no longer connected.` }}
  />
);

interface Boundary {
  title: string;
  message: string;
  confirmLabel: string;
  onConfirm: () => Promise<unknown>;
  done: Parameters<ReturnType<typeof useToast>['show']>[0];
}

function BoundaryDialog({ visible, onClose, onDone, title, message, confirmLabel, onConfirm, done }: BoundaryDialogProps & Boundary) {
  const toast = useToast();
  const { run, busy, error, clear } = useTask();
  const close = () => {
    clear();
    onClose();
  };
  return (
    <ConfirmDialog
      visible={visible} title={title} message={message} confirmLabel={confirmLabel} tone="danger" loading={busy} onCancel={close}
      onConfirm={() =>
        run(async () => {
          await onConfirm();
          close();
          toast.show(done);
          onDone?.();
        })
      }
    >
      <Problem message={error} />
    </ConfirmDialog>
  );
}
