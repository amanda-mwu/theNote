import { useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { actions } from '@/data';
import type { RequestIn } from '@/domain/types';
import { formatDate } from '@/features/settings/format';
import { Problem } from '@/features/settings/parts';
import { useTask } from '@/features/settings/useTask';
import {
  Avatar, Banner, Button, Card, ConfirmDialog, IconButton, ListRow, Sheet, Text, useToast,
} from '@/ui/components';
import { routes } from '@/ui/routes';
import { useTheme } from '@/ui/theme';

import { BlockDialog } from './BoundaryDialogs';

export interface RequestCardProps {
  request: RequestIn;
  /** Under 18: asks whether they know the person before anything is accepted. */
  minor: boolean;
}

/** Someone would like to connect. Declining, blocking and reporting are never announced to them. */
export function RequestCard({ request, minor }: RequestCardProps) {
  const router = useRouter();
  const toast = useToast();
  const { run, busy, error, clear } = useTask();
  const [open, setOpen] = useState<'none' | 'know' | 'more' | 'block'>('none');
  const { largeText } = useTheme();
  const name = request.display_name;
  const asked = <Text variant="caption" tone="muted">Asked on {formatDate(request.created_at)}</Text>;
  const close = () => {
    clear();
    setOpen('none');
  };

  const accept = () =>
    run(async () => {
      const { needs_guardian } = await actions.acceptRequest(request.id);
      close();
      toast.show(
        needs_guardian
          ? { message: `Almost there. Your parent or guardian needs to say yes to ${name} first.`, duration: 9000 }
          : // The other side may still wait for a guardian. The server doesn't say, so this is the same for everyone.
            { message: `Accepted. You can write to ${name} as soon as they’re in your people.`, tone: 'success' },
      );
    });
  const decline = () =>
    run(async () => {
      await actions.declineRequest(request.id);
      close();
      toast.show({ message: 'Declined. We don’t tell them.' });
    });

  return (
    <Card variant="raised" style={styles.card}>
      <View style={styles.head}>
        <Avatar id={request.avatar} size={52} />
        <View style={styles.words}>
          <Text variant="subheading">{name}</Text>
          {largeText ? null : asked}
        </View>
        <IconButton icon="more" label={`More about the request from ${name}`} onPress={() => setOpen('more')} />
      </View>
      {largeText ? asked : null}
      {request.other_is_adult ? (
        <Banner
          tone="warning"
          title={`${name} is an adult`}
          message="Only say yes if you know them in real life. Not sure? Ask an adult you trust."
        />
      ) : null}
      {open === 'none' ? <Problem message={error} /> : null}
      <View style={styles.buttons}>
        <Button
          label="Accept" icon="check" size="inline" variant="secondary" disabled={busy}
          accessibilityLabel={`Accept ${name}`}
          onPress={minor ? () => setOpen('know') : accept}
        />
        <Button
          label="Decline" size="inline" variant="quiet" disabled={busy}
          accessibilityLabel={`Decline ${name}`} onPress={decline}
        />
      </View>

      <ConfirmDialog
        visible={open === 'know'}
        title="Do you know this person in real life?"
        message={
          request.other_is_adult
            ? `${name} is an adult. Say yes only if this is someone you and your family know, like a relative or a teacher.`
            : `Names and pictures can be made up. Say yes only if you’re sure who ${name} is.`
        }
        confirmLabel="Yes, I know them"
        cancelLabel="Not now"
        loading={busy}
        onConfirm={accept}
        onCancel={close}
      >
        <Problem message={error} />
        <Button label="No, decline the request" variant="secondary" disabled={busy} onPress={decline} />
      </ConfirmDialog>

      <Sheet visible={open === 'more'} onClose={close} title={`Request from ${name}`}>
        <Text tone="muted">{name} isn’t told if you decline, block or report.</Text>
        <Card padded={false}>
          <ListRow
            icon="flag" title={`Report ${name}`}
            onPress={() => {
              close();
              router.push(routes.report({ request: request.id }));
            }}
          />
          <ListRow icon="block" title={`Block ${name}`} tone="danger" onPress={() => setOpen('block')} />
        </Card>
      </Sheet>
      <BlockDialog id={request.id} name={name} visible={open === 'block'} onClose={close} />
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: 14 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  words: { flex: 1, minWidth: 0 },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});
