import { useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { Icon } from '@/art';
import { actions, useAccount, useNewStamp, useOutbox, useSyncStatus } from '@/data';
import { STAMPS } from '@/domain/catalog';
import { Banner, Button, Card, Text, useToast } from '@/ui/components';
import { routes } from '@/ui/routes';
import { WaitingCode } from '@/features/recovery/WaitingCode';
import { openSite } from '@/ui/site';
import { useTheme } from '@/ui/theme';
import { useRun } from '@/ui/useRun';

import { ReminderOffer } from './ReminderOffer';
import { SyncNotice } from './status';
import { isUnsent } from './UnsentItem';

/** Everything on Home that is not a letter. Usually nothing at all. */
export function HomeNotices() {
  const router = useRouter();
  const account = useAccount();
  const { online } = useSyncStatus();
  const outbox = useOutbox() ?? [];
  const newStamp = useNewStamp();
  const letters = outbox.filter(isUnsent);
  const attention = letters.filter((item) => item.status === 'attention').length;
  const waiting = letters.filter((item) => item.status === 'waiting').length;
  const requests = account?.requests_in ?? [];
  const stamp = STAMPS.find((s) => s.id === newStamp);
  return (
    <>
      {account?.notices.map((notice) => <SafetyNotice key={notice.id} id={notice.id} />)}
      <WaitingCode />
      <SyncNotice />
      {attention > 0 ? (
        <Banner
          tone="warning" message={attention === 1 ? 'Something you wrote couldn’t be sent yet. Your words are safe.' : 'A few things you wrote couldn’t be sent yet. Your words are safe.'}
          action={{ label: 'Have a look', onPress: () => router.push(routes.sent) }}
        />
      ) : null}
      {waiting > 0 && online ? (
        <Banner
          icon="send" message="Something you wrote is still on its way. We keep trying."
          action={{ label: 'See what', onPress: () => router.push(routes.sent) }}
        />
      ) : null}
      {requests.length > 0 ? (
        <Banner
          icon="personAdd"
          message={requests.length === 1 ? `${requests[0]!.display_name} would like to write with you.` : 'A few people would like to write with you.'}
          action={{ label: 'Open People', onPress: () => router.push(routes.people) }}
        />
      ) : null}
      {stamp ? (
        <Banner
          tone="success" icon="stampBook" title="A little something for your collection." message={`The ${stamp.name} stamp is yours now.`}
          action={{
            label: 'Open the stamp book',
            onPress: () => {
              void actions.dismissNewStamp();
              router.push(routes.stamps);
            },
          }}
          onDismiss={() => void actions.dismissNewStamp()}
        />
      ) : null}
      <ReminderOffer />
    </>
  );
}

/** A warning from a moderator, until it has been read. */
function SafetyNotice({ id }: { id: string }) {
  const { colors } = useTheme();
  const { run, busy } = useRun();
  const toast = useToast();
  const read = async () => {
    if (!(await openSite('guidelines'))) toast.show({ message: 'We couldn’t open that page just now.', tone: 'error' });
  };
  return (
    <Card variant="raised" style={styles.notice}>
      <View style={styles.head}>
        <Icon name="shield" color={colors.primary} />
        <Text variant="heading" style={styles.title}>A note from our safety team</Text>
      </View>
      <Text>
        Something you sent didn’t fit our guidelines. Please take a moment to read them. If it happens again, your account may be
        paused.
      </Text>
      <Button variant="secondary" label="Read the guidelines" onPress={() => void read()} />
      <Button variant="quiet" label="I’ve read this" loading={busy} onPress={() => void run(() => actions.dismissNotice(id))} />
    </Card>
  );
}

const styles = StyleSheet.create({
  notice: { gap: 10 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  title: { flex: 1 },
});
