import { useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { actions, type LocalLetter } from '@/data';
import { ConfirmDialog, IconButton, ListRow, Sheet, useToast } from '@/ui/components';
import { routes } from '@/ui/routes';
import { useBack } from '@/features/start/useBack';
import { useRun } from '@/ui/useRun';

import { PUT_AWAY_HINT } from './format';

export interface LetterMenuProps {
  letter: LocalLetter;
  name: string;
  /** Put it into the archive and leave the page. */
  onPutAway: () => void;
}

/** Put away, keep for later, report and delete. All of it stays with the reader. */
export function LetterMenu({ letter, name, onPutAway }: LetterMenuProps) {
  const router = useRouter();
  const back = useBack();
  const toast = useToast();
  const { run, busy } = useRun();
  const [open, setOpen] = useState<'menu' | 'delete' | null>(null);
  const close = () => setOpen(null);

  const putAway = () => {
    close();
    onPutAway();
  };
  const takeOut = () => {
    close();
    void run(async () => {
      await actions.setLetterState(letter.id, { archived: false });
      toast.show({ message: letter.mine ? 'Moved back.' : 'It’s back on Home.' });
    });
  };
  const remove = () =>
    run(async () => {
      await actions.setLetterState(letter.id, { deleted: true });
      close();
      toast.show({ message: 'Your copy is deleted.' });
      back();
    });
  // The other person wrote it, or wrote the answer.
  const reportable = !letter.mine || letter.answer !== null;

  return (
    <>
      <IconButton icon="more" label="More" onPress={() => setOpen('menu')} />
      <Sheet visible={open === 'menu'} onClose={close} title={letter.kind === 'note' ? 'This note' : 'This question'}>
        <View style={styles.bleed}>
          {letter.archived ? (
            <ListRow icon="restore" title="Take it out again" subtitle="It’s in the Archive now" onPress={takeOut} />
          ) : (
            <ListRow icon="archive" title="Put away" subtitle={PUT_AWAY_HINT} onPress={putAway} />
          )}
          {reportable ? (
            <ListRow
              icon="flag" title="Report" subtitle={`${name} won’t be told`}
              onPress={() => {
                close();
                router.push(routes.report({ person: letter.other_id, letter: letter.id }));
              }}
            />
          ) : null}
          <ListRow icon="trash" tone="danger" title="Delete my copy" onPress={() => setOpen('delete')} />
        </View>
      </Sheet>
      <ConfirmDialog
        visible={open === 'delete'} tone="danger" title="Delete your copy?" confirmLabel="Delete my copy" cancelLabel="Keep it" loading={busy}
        message={`It’s removed from your mailbox and can’t be brought back. This doesn’t touch the copy ${name} may have, and nobody is told.`}
        onConfirm={() => void remove()} onCancel={close}
      />
    </>
  );
}

const styles = StyleSheet.create({ bleed: { marginHorizontal: -20 } });
