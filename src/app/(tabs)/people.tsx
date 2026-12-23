import { useRouter } from 'expo-router';
import { useState } from 'react';
import { RefreshControl, StyleSheet, View } from 'react-native';

import type { IconName } from '@/art';
import { actions, useAccount, useSyncStatus } from '@/data';
import type { Invitation, RequestOut } from '@/domain/types';
import { isBlocked, sortPeople } from '@/features/people/labels';
import { PersonRow } from '@/features/people/PersonRow';
import { RequestCard } from '@/features/people/RequestCard';
import { daysLeft } from '@/features/settings/format';
import { Problem, Rows, Section } from '@/features/settings/parts';
import { useTask } from '@/features/settings/useTask';
import {
  Banner, Button, ConfirmDialog, EmptyState, Header, IconButton, ListRow, OfflineBanner, Screen, Skeleton, useToast,
} from '@/ui/components';
import { routes } from '@/ui/routes';
import { useRun } from '@/ui/useRun';

export default function PeopleScreen() {
  const router = useRouter();
  const account = useAccount();
  const { online } = useSyncStatus();
  const { run, busy } = useRun();

  if (!account) {
    return (
      <Screen insideTabs header={<Header title="People" large />}>
        <View accessible accessibilityRole="progressbar" accessibilityLabel="Loading" style={styles.group}>
          <Skeleton height={72} radius={14} />
          <Skeleton height={72} radius={14} />
        </View>
      </Screen>
    );
  }

  const child = account.profile.age_band === 'child';
  const { current, past } = sortPeople(account.connections);
  const { requests_in: requestsIn, requests_out: requestsOut, invitations, guardian } = account;
  const add = () => router.push(routes.addPerson);
  const guardianName = guardian?.display_name ?? 'Your parent or guardian';

  return (
    <Screen
      insideTabs
      header={
        <Header title="People" large actions={child ? undefined : <IconButton icon="personAdd" label="Add someone" onPress={add} />} />
      }
      refreshControl={<RefreshControl refreshing={busy} onRefresh={() => run(actions.sync)} />}
    >
      {online ? null : <OfflineBanner message="You’re offline. You can look around, but requests need a connection." />}

      {requestsIn.length > 0 ? (
        <Section
          title={requestsIn.length === 1 ? 'Someone would like to write to you' : 'People who would like to write to you'}
          subtitle="Take your time. They only see that it’s waiting."
        >
          <View style={styles.group}>
            {requestsIn.map((request) => (
              <RequestCard key={request.id} request={request} minor={account.profile.age_band !== 'adult'} />
            ))}
          </View>
        </Section>
      ) : null}

      {current.length > 0 ? (
        <Section title="Your people">
          <Rows>
            {current.map((person) => (
              <PersonRow key={person.id} person={person} onPress={() => router.push(routes.person(person.user_id))} />
            ))}
          </Rows>
          {child ? null : <Button variant="secondary" icon="personAdd" label="Add someone" onPress={add} />}
        </Section>
      ) : requestsIn.length === 0 ? (
        <EmptyState
          illustration="yourPeople"
          title="Your people will be here"
          message={
            child
              ? `${guardianName} helps you add the people you know.`
              : 'The Note is for people you already know. Invite one, and you can start leaving each other letters.'
          }
          action={child ? undefined : { label: 'Add someone', onPress: add }}
        />
      ) : null}

      {child && current.length > 0 ? (
        <Banner tone="info" icon="family" message={`${guardianName} helps you add people and says yes to each new one.`} />
      ) : null}

      {requestsOut.length > 0 ? (
        <Section title="Waiting for an answer" subtitle="People see a request the next time they open The Note, so you could let them know. We never say if someone said no.">
          <Rows>{requestsOut.map((request) => <SentRequest key={request.id} request={request} />)}</Rows>
          <Button variant="quiet" icon="write" label="Start a first note" onPress={() => router.push(routes.write())} />
        </Section>
      ) : null}

      {invitations.length > 0 && !child ? (
        <Section title="Open invitations" subtitle="Each works once. We don’t keep a readable copy of the code.">
          <Rows>{invitations.map((invitation) => <OpenInvitation key={invitation.id} invitation={invitation} />)}</Rows>
        </Section>
      ) : null}

      {past.length > 0 ? (
        <Section title="Past" subtitle="People you’re not connected with now, whose letters you still have.">
          <Rows>
            {past.map((person) => (
              <PersonRow
                key={person.id} person={person} blocked={isBlocked(account, person.user_id)}
                onPress={() => router.push(routes.person(person.user_id))}
              />
            ))}
          </Rows>
        </Section>
      ) : null}
    </Screen>
  );
}

const SentRequest = ({ request }: { request: RequestOut }) => (
  <OpenRow
    title={request.hint} expiresAt={request.expires_at} icon="clock" hint="Opens the option to take the request back"
    question="Take this request back?" message={`Your request (${request.hint}) will be withdrawn.`}
    confirmLabel="Take it back" cancelLabel="Keep waiting" done="Request taken back." onEnd={() => actions.cancelRequest(request.id)}
  />
);

const OpenInvitation = ({ invitation }: { invitation: Invitation }) => (
  <OpenRow
    title="Invitation" expiresAt={invitation.expires_at} icon="qr" hint="Opens the option to cancel the invitation"
    question="Cancel this invitation?" message="Its code and link will stop working. You can always make a new one."
    confirmLabel="Cancel invitation" cancelLabel="Keep it" done="Invitation cancelled." onEnd={() => actions.revokeInvitation(invitation.id)}
  />
);

interface OpenRowProps {
  title: string;
  expiresAt: string;
  icon: IconName;
  hint: string;
  question: string;
  message: string;
  confirmLabel: string;
  cancelLabel: string;
  onEnd: () => Promise<unknown>;
  /** Said once it has ended. */
  done: string;
}

/** Something that waits for another person and can be ended early. */
function OpenRow({ title, expiresAt, icon, hint, question, message, confirmLabel, cancelLabel, onEnd, done }: OpenRowProps) {
  const [asking, setAsking] = useState(false);
  const { run, busy, error } = useTask();
  const toast = useToast();
  return (
    <View>
      <ListRow title={title} subtitle={daysLeft(expiresAt)} icon={icon} accessibilityHint={hint} onPress={() => setAsking(true)} />
      <ConfirmDialog
        visible={asking} title={question} message={message} confirmLabel={confirmLabel} cancelLabel={cancelLabel} loading={busy}
        onCancel={() => setAsking(false)}
        onConfirm={() =>
          run(async () => {
            await onEnd();
            toast.show({ message: done });
          })
        }
      >
        <Problem message={error} />
      </ConfirmDialog>
    </View>
  );
}

const styles = StyleSheet.create({ group: { gap: 14 } });
