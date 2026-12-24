import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { actions, useAccount } from '@/data';
import type { IconName } from '@/art';
import { Banner, Button, Card, Text, TextField, useToast } from '@/ui/components';

import { FreshCode } from './FreshCode';
import { Points, Problem } from './parts';
import { removeSharedFiles, shareExport } from './shareExport';
import { useTask } from './useTask';

/** A child of the guardian who is signed in. `id` is the enrolment until the child has joined. */
export interface ChildRef { id: string; name: string; joined: boolean }
export interface FlowProps {
  /** Leave out for the person's own account. */
  child?: ChildRef | undefined;
  onDone?: (() => void) | undefined;
}

/** Copy of one's own data, or a child's. Also for the screen of a suspended account. */
export function ExportFlow({ child }: Pick<FlowProps, 'child'>) {
  const [data, setData] = useState<{ value: unknown }>();
  const { run, busy, error } = useTask();
  useEffect(() => {
    removeSharedFiles();
    return removeSharedFiles;
  }, []);

  const contents = child
    ? `The file holds ${child.name}’s profile, people, settings, and the letters and answers ${child.name} wrote. Letters from other people are not in it.`
    : 'The file holds your profile, people, settings, stamps, and every letter in your mailbox. It opens in any text editor.';
  return (
    <View style={styles.flow}>
      <Text>{contents}</Text>
      <Banner tone="info" icon="lock" message="Anyone who has the file can read it. Keep it somewhere safe." />
      {data ? (
        <Card variant="raised" style={styles.card}>
          <Text variant="heading">Your copy is ready</Text>
          <Text tone="muted">Choose where to keep it. It isn’t stored in the app.</Text>
          <Problem message={error} />
          <Button label="Save or share the file" icon="share" loading={busy} onPress={() => run(() => shareExport(data.value))} />
        </Card>
      ) : (
        <FreshCode
          confirmLabel="Prepare my copy"
          onConfirmed={async () => setData({ value: await (child ? actions.childExport(child.id) : actions.exportMyData()) })}
        />
      )}
    </View>
  );
}

const WORD = 'DELETE';

/** Deletes one's own account, or a child's: consequences, a typed word, then a new code. */
export function DeleteFlow({ child, onDone }: FlowProps) {
  const account = useAccount();
  const toast = useToast();
  const [typed, setTyped] = useState('');
  const sure = typed.trim().toUpperCase() === WORD;

  const who = child?.name ?? 'you';
  const entered = child?.joined === false;
  const points: { icon: IconName; text: string }[] = entered
    ? [
        {
          icon: 'info',
          text: `${child.name} hasn’t joined, so there are no letters. The name and email you entered are deleted, and ${child.name} can’t join with them.`,
        },
      ]
    : [
        {
          icon: 'envelope',
          text: `Every letter and answer ${who} wrote disappears from both mailboxes: ${child ? 'theirs' : 'yours'} and the other person’s.`,
        },
        { icon: 'questions', text: `Answers to ${child ? `${child.name}’s` : 'your'} questions go with the questions.` },
        { icon: 'people', text: `${child ? `${child.name}’s` : 'Your'} profile, people, stamps and settings are deleted too.` },
        { icon: 'info', text: 'Copies someone saved another way, like a screenshot, are out of our reach.' },
      ];
  const children = child ? [] : (account?.children ?? []);
  if (children.length > 0) {
    points.push({
      icon: 'family',
      text: `Your permission for ${children.map((c) => c.display_name).join(' and ')} ends, so they lose access.`,
    });
  }

  return (
    <View style={styles.flow}>
      <Text variant="heading">
        {entered ? 'Delete what you entered?' : child ? `Delete ${child.name}’s account for good?` : 'Delete your account for good?'}
      </Text>
      <Points items={points} />
      {entered ? null : (
        <Banner
          tone="warning"
          // Someone locked or paused has no account here and can't get a copy.
          message={account ? 'This can’t be undone. If you’d like to keep the letters, get a copy first.' : 'This can’t be undone.'}
        />
      )}
      <TextField
        label={`Type ${WORD} to confirm`}
        value={typed}
        onChangeText={setTyped}
        autoCapitalize="characters"
        autoCorrect={false}
        autoComplete="off"
      />
      {sure ? (
        <FreshCode
          tone="danger"
          confirmLabel={entered ? 'Delete it' : child ? `Delete ${child.name}’s account` : 'Delete my account'}
          onConfirmed={async () => {
            if (child) await actions.childDelete(child.id);
            else await actions.deleteMyAccount();
            const done = child ? `${child.name}’s account is deleted.` : 'Your account is deleted. Take care.';
            toast.show({ message: entered ? 'Deleted.' : done, tone: 'success' });
            onDone?.();
          }}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({ flow: { gap: 18 }, card: { gap: 12 } });
