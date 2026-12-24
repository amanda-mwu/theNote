import * as Clipboard from 'expo-clipboard';
import { useRouter } from 'expo-router';
import { useState } from 'react';

import { actions, useAccount, useDraft } from '@/data';
import type { StationeryId } from '@/domain/catalog';
import { newDraftId } from '@/features/write/compose';
import { Banner, Button, ConfirmDialog, Header, Screen, Text, useToast } from '@/ui/components';
import { routes } from '@/ui/routes';
import { useBack } from '@/features/start/useBack';
import { useRun } from '@/ui/useRun';

import { LetterText } from './LetterText';

const REASON = {
  gone: 'The question isn’t here any more, so this answer can’t be sent. Your words are still yours.',
  answered: 'This question already has an answer, maybe from another device of yours. These words weren’t sent.',
  waiting: 'Another answer to this question is already waiting to be sent. These words are a draft.',
};
export type KeptReason = keyof typeof REASON;

export interface KeptWordsProps {
  draftId: string;
  body: string;
  stationery: StationeryId;
  reason: KeptReason;
  /** Who asked, when that is still known. */
  personId?: string | undefined;
  /** The question, when it is still here. */
  letterId?: string | undefined;
}

/** An answer that can't be sent any more: all of it to read, copy, use again or delete. */
export function KeptWords({ draftId, body, stationery, reason, personId, letterId }: KeptWordsProps) {
  const router = useRouter();
  const back = useBack();
  const toast = useToast();
  const { run, busy } = useRun();
  const [deleting, setDeleting] = useState(false);
  const account = useAccount();
  const [noteId] = useState(() => newDraftId('note'));
  const { save } = useDraft(noteId);

  const copy = () =>
    run(async () => {
      await Clipboard.setStringAsync(body);
      toast.show({ message: 'Copied.', tone: 'success' });
    });
  const startNote = () => {
    const person = account?.connections.find((c) => c.user_id === personId && c.active);
    save({ kind: 'note', connectionId: person?.id ?? null, letterId: null, body, style: { stationery } });
    router.replace(routes.write({ draft: noteId }));
  };
  const remove = () =>
    run(async () => {
      await actions.deleteDraft(draftId);
      setDeleting(false);
      back();
    });

  return (
    <Screen header={<Header title="Your words" onBack={back} />}>
      <Banner
        message={REASON[reason]}
        action={letterId ? { label: 'See the question', onPress: () => router.replace(routes.letter(letterId)) } : undefined}
      />
      <LetterText kind="answer" body={body} stationery={stationery} caption="You wrote" signature={account?.profile.display_name} />
      <Button label="Start a new note with them" icon="write" disabled={busy} onPress={startNote} />
      <Button variant="secondary" label="Copy" disabled={busy} onPress={() => void copy()} />
      <Button variant="quiet" label="Delete" disabled={busy} onPress={() => setDeleting(true)} />
      <Text variant="caption" tone="muted" align="center">They stay in your drafts until you delete them.</Text>
      <ConfirmDialog
        visible={deleting} tone="danger" title="Delete these words?" confirmLabel="Delete" cancelLabel="Keep them" loading={busy}
        message="They are only on this device, so they can’t be brought back." onConfirm={() => void remove()} onCancel={() => setDeleting(false)}
      />
    </Screen>
  );
}
