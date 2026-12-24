import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { actions, useAccount, useDrafts, type Draft } from '@/data';
import { letterCaption, letterDate } from '@/features/letters/format';
import { nameOf } from '@/features/letters/people';
import { Page, Rows } from '@/features/settings/parts';
import { ConfirmDialog, EmptyState, EnvelopeListSkeleton, IconButton, ListRow, Text } from '@/ui/components';
import { routes } from '@/ui/routes';
import { useRun } from '@/ui/useRun';

export default function Drafts() {
  const router = useRouter();
  // From Questions: without the notes.
  const onlyQuestions = useLocalSearchParams<{ kind?: string }>().kind === 'question';
  const drafts = useDrafts()?.filter((d) => !onlyQuestions || d.kind !== 'note');
  const connections = useAccount()?.connections;
  const { run, busy } = useRun();
  const [removing, setRemoving] = useState<Draft>();

  const title = (draft: Draft) => {
    if (draft.kind === 'answer') return 'An answer';
    const person = draft.connectionId && connections?.find((c) => c.id === draft.connectionId);
    return person ? `${letterCaption({ kind: draft.kind, mine: true })} ${nameOf(person)}` : `A ${draft.kind}, not addressed yet`;
  };
  return (
    <Page title={onlyQuestions ? 'Question drafts' : 'Drafts'}>
      {!drafts ? (
        <EnvelopeListSkeleton count={2} />
      ) : drafts.length === 0 ? (
        <EmptyState
          illustration="leaveNote" title="No drafts" message="Whatever you start writing is saved here by itself."
          action={{ label: 'Write something', onPress: () => router.push(routes.write(onlyQuestions ? { kind: 'question' } : {})) }}
        />
      ) : (
        <>
          <Text tone="muted">Only on this device. Nobody else can see them.</Text>
          <Rows>
            {drafts.map((draft) => (
              <View key={draft.id} style={styles.row}>
                <View style={styles.words}>
                  <ListRow
                    icon={draft.kind === 'note' ? 'note' : draft.kind === 'question' ? 'questions' : 'write'}
                    title={title(draft)} subtitle={`${beginning(draft.body)} · ${letterDate(draft.updatedAt)}`} trailing={<View />}
                    onPress={() => router.push(draft.kind === 'answer' && draft.letterId ? routes.answer(draft.letterId, draft.id) : routes.write({ draft: draft.id }))}
                  />
                </View>
                <IconButton icon="trash" label={`Delete: ${title(draft)}`} onPress={() => setRemoving(draft)} />
              </View>
            ))}
          </Rows>
        </>
      )}
      <ConfirmDialog
        visible={removing !== undefined} tone="danger" title="Delete this draft?" confirmLabel="Delete draft" cancelLabel="Keep it" loading={busy}
        message="These words are only on this device, so they can’t be brought back."
        onCancel={() => setRemoving(undefined)}
        onConfirm={() => void run(async () => {
          if (removing) await actions.deleteDraft(removing.id);
          setRemoving(undefined);
        })}
      />
    </Page>
  );
}

function beginning(body: string, length = 60) {
  const characters = Array.from(body.trim().replace(/\s+/g, ' '));
  return characters.slice(0, length).join('').trimEnd() + (characters.length > length ? '…' : '');
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', paddingRight: 6 },
  words: { flex: 1, minWidth: 0 },
});
