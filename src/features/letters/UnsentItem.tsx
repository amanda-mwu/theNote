import { useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Icon } from '@/art';
import { actions, useAccount, useLetter, type OutboxItem } from '@/data';
import { ERROR_TEXT } from '@/domain/errors';
import { Button, Card, Text, useToast } from '@/ui/components';
import { routes } from '@/ui/routes';
import { useTheme } from '@/ui/theme';
import { useRun } from '@/ui/useRun';

import { letterCaption, mayHaveArrived } from './format';
import { SOMEONE, nameOf, usePeople } from './people';

type Unsent = Extract<OutboxItem, { kind: 'letter' | 'answer' }>;
export const isUnsent = (item: OutboxItem): item is Unsent => item.kind === 'letter' || item.kind === 'answer';

/** An answer belongs to its question. */
export const unsentKind = (item: Unsent) => (item.kind === 'answer' ? 'question' : item.letter.kind);

/** Something written here that the server does not have yet, with what can be done about it. */
export function UnsentItem({ item }: { item: Unsent }) {
  const router = useRouter();
  const toast = useToast();
  const { colors } = useTheme();
  const { run, busy } = useRun();
  const [all, setAll] = useState(false);
  const people = usePeople();
  const connections = useAccount()?.connections;
  const question = useLetter(item.kind === 'answer' ? item.answer.letterId : '');

  const name =
    item.kind === 'letter'
      // By person first: connecting again gives a new connection.
      ? nameOf((item.personId && people.byUser.get(item.personId)) || connections?.find((c) => c.id === item.letter.connectionId))
      : question ? people.name(question.other_id) : SOMEONE;
  const what = item.kind === 'answer' ? 'Your answer for' : letterCaption({ kind: item.letter.kind, mine: true });
  const body = item.kind === 'letter' ? item.letter.body : item.answer.body;
  const attention = item.status === 'attention';

  const retry = () =>
    run(async () => {
      const result = await actions.retryOutboxItem(item.id);
      if (result.status === 'sent') toast.show({ message: `Tucked away for ${name}.`, tone: 'success' });
      else if (result.status === 'waiting') toast.show({ message: 'Not sent yet. We’ll keep trying.' });
      else toast.show({ message: ERROR_TEXT[result.error], tone: 'error' });
    });
  const edit = () =>
    run(async () => {
      const taken = await actions.cancelOutboxItem(item.id);
      if (taken.status === 'draft') {
        if (taken.maybeArrived) toast.show({ message: mayHaveArrived(name) });
        router.push(item.kind === 'answer' ? routes.answer(item.answer.letterId, taken.draftId) : routes.write({ draft: taken.draftId }));
      } else toast.show({ message: 'It had already been sent.' });
    });

  return (
    <Card style={styles.card}>
      <View style={styles.head}>
        <Icon name={attention ? 'warning' : 'send'} color={attention ? colors.danger : colors.inkMuted} size={21} />
        <Text variant="bodyStrong" style={styles.fill}>{`${what} ${name}`}</Text>
      </View>
      <Text numberOfLines={all ? undefined : 3} selectable>{body}</Text>
      {!all && body.length > 80 ? <Button size="inline" variant="quiet" label="Read all of it" onPress={() => setAll(true)} /> : null}
      <Text variant="caption" tone="muted">
        {attention && item.error
          ? ERROR_TEXT[item.error]
          : item.status === 'sending' ? 'On its way…' : 'Saved on this device. It goes out by itself.'}
      </Text>
      {item.status === 'sending' ? null : (
        <View style={styles.actions}>
          <Button size="inline" variant="secondary" label="Send now" loading={busy} onPress={() => void retry()} />
          <Button size="inline" variant="quiet" label="Take it back" disabled={busy} accessibilityHint="Turns it into a draft" onPress={() => void edit()} />
        </View>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: 8 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  fill: { flex: 1 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingTop: 4 },
});
