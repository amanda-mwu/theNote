import { useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { actions } from '@/data';
import type { Child, InvitationWithCode, RequestIn } from '@/domain/types';
import { ChildMissing } from '@/features/family/ChildMissing';
import { useChild } from '@/features/family/useChild';
import { InvitationCard } from '@/features/people/InvitationCard';
import { formatDate } from '@/features/settings/format';
import { Page, Problem, Rows, Section, WaitingPage } from '@/features/settings/parts';
import { useTask } from '@/features/settings/useTask';
import {
  Avatar, Banner, Button, Card, ConfirmDialog, ListRow, SwitchRow, Text, useToast,
} from '@/ui/components';
import { routes } from '@/ui/routes';

export default function ChildScreen() {
  const router = useRouter();
  const { loading, child, ref } = useChild();
  const [withdrawing, setWithdrawing] = useState(false);
  const [releasing, setReleasing] = useState(false);
  if (loading) return <WaitingPage title="" />;
  if (!child || !ref) return <ChildMissing />;
  const { name } = ref;
  const joined = child.child_id !== null;
  const allowed = child.status !== 'consent_revoked';

  return (
    <Page title={name}>
      {child.status === 'invited' ? (
        <Card variant="sunken" style={styles.words}>
          <Text variant="subheading" accessibilityRole="header">{name} hasn’t joined yet</Text>
          <Text>
            On their phone, {name} makes an account with the email you entered. If that doesn’t happen within 30 days, we
            delete what you entered. Was the email misspelled? Delete this and start again.
          </Text>
        </Card>
      ) : null}
      {allowed ? null : (
        <>
          <Banner
            tone="warning" title="Permission was taken back"
            message={`${name} can’t use The Note. Their information is deleted 30 days after that, unless you give permission again with the same email.`}
          />
          <Button label="Give permission again" onPress={() => router.push(routes.familyStart)} />
        </>
      )}

      {child.status === 'active' ? <Controls child={child} childId={ref.id} name={name} /> : null}

      <Section title="Data and permission">
        <Rows>
          {joined ? (
            <ListRow
              title="Get a copy" subtitle={`What we collected from ${name}`} icon="download"
              onPress={() => router.push(routes.childExport(child.enrollment_id))}
            />
          ) : null}
          {allowed ? (
            <ListRow title="Take back permission" icon="block" tone="danger" onPress={() => setWithdrawing(true)} />
          ) : null}
          {joined && !allowed ? (
            <ListRow
              title="Release this account" subtitle="So another parent or guardian can look after it" icon="people"
              onPress={() => setReleasing(true)}
            />
          ) : null}
          <ListRow
            title={joined ? `Delete ${name}’s account` : 'Delete what I entered'} icon="trash" tone="danger"
            onPress={() => router.push(routes.childDelete(child.enrollment_id))}
          />
        </Rows>
      </Section>
      <WithdrawDialog id={ref.id} name={name} visible={withdrawing} onClose={() => setWithdrawing(false)} />
      <ReleaseDialog id={ref.id} name={name} visible={releasing} onClose={() => setReleasing(false)} />
    </Page>
  );
}

function Controls({ child, childId, name }: { child: Child; childId: string; name: string }) {
  const sharing = useTask();
  const [removing, setRemoving] = useState<Child['connections'][number]>();
  const [asking, setAsking] = useState(false);
  const toast = useToast();
  const removal = useTask();
  return (
    <>
      <Problem message={sharing.error} />
      <Rows>
        <SwitchRow
          title={`${name} can send letters`} icon="send" value={child.sharing_enabled} disabled={sharing.busy}
          subtitle={`When off, ${name} can still read letters but not send any.`}
          onValueChange={(enabled) => void sharing.run(() => actions.childSetSharing(childId, enabled))}
        />
      </Rows>
      <Text variant="caption" tone="muted">You can’t read {name}’s letters here. If something worries you, talk with {name} first.</Text>

      {child.pending.length > 0 ? (
        <Section title="Waiting for you" subtitle={`These people and ${name} can write to each other only if you say yes.`}>
          <View style={styles.list}>
            {child.pending.map((request) => <PendingCard key={request.id} request={request} childName={name} />)}
          </View>
        </Section>
      ) : null}

      <Section title={`${name}’s people`} subtitle={child.connections.length > 0 ? 'Tap someone to remove them.' : undefined}>
        {child.connections.length > 0 ? (
          <Rows>
            {child.connections.map((person) => (
              <ListRow
                key={person.id} title={person.display_name} leading={<Avatar id={person.avatar} />}
                accessibilityHint="Opens the option to remove"
                onPress={() => {
                  removal.clear();
                  setRemoving(person);
                  setAsking(true);
                }}
              />
            ))}
          </Rows>
        ) : (
          <Text tone="muted">Nobody yet. Make an invitation for someone you both know.</Text>
        )}
        <ChildInvitation childId={childId} name={name} />
      </Section>

      <ConfirmDialog
        visible={asking} title={`Remove ${removing?.display_name ?? ''}?`}
        message={`${name} and ${removing?.display_name ?? ''} won’t be able to write to each other. Letters they already have stay with both of them. We don’t send a message about it.`}
        confirmLabel="Remove" tone="danger" loading={removal.busy} onCancel={() => setAsking(false)}
        onConfirm={() =>
          removal.run(async () => {
            if (removing) await actions.childRemoveConnection(childId, removing.id);
            setAsking(false);
            toast.show({ message: 'Removed.' });
          })
        }
      >
        <Problem message={removal.error} />
      </ConfirmDialog>
    </>
  );
}

function PendingCard({ request, childName }: { request: RequestIn; childName: string }) {
  const toast = useToast();
  const { run, busy, error } = useTask();
  const name = request.display_name;
  const decide = (approve: boolean) => () =>
    run(async () => {
      await actions.childDecideRequest(request.id, approve);
      // The other person may still have to accept, and nobody says so for them.
      toast.show({ message: approve ? `You said yes to ${name}.` : 'Declined. We don’t tell them.', tone: approve ? 'success' : 'neutral' });
    });
  return (
    <Card variant="raised" style={styles.words}>
      <View style={styles.head}>
        <Avatar id={request.avatar} size={52} />
        <View style={styles.fill}>
          <Text variant="subheading">{name}</Text>
          <Text variant="caption" tone="muted">
            {request.other_is_adult ? 'Adult' : 'Under 18'} · {formatDate(request.created_at)}
          </Text>
        </View>
      </View>
      <Text>Do you know who this is? Ask {childName} if you’re not sure. Names and pictures can be made up.</Text>
      <Problem message={error} />
      <View style={styles.buttons}>
        <Button label="Approve" icon="check" size="inline" variant="secondary" disabled={busy} accessibilityLabel={`Approve ${name}`} onPress={decide(true)} />
        <Button label="Decline" size="inline" variant="quiet" disabled={busy} accessibilityLabel={`Decline ${name}`} onPress={decide(false)} />
      </View>
    </Card>
  );
}

function ChildInvitation({ childId, name }: { childId: string; name: string }) {
  const { run, busy, error } = useTask();
  const [invitation, setInvitation] = useState<InvitationWithCode>();
  return (
    <View style={styles.list}>
      {invitation ? <InvitationCard invitation={invitation} childName={name} /> : null}
      <Problem message={error} />
      <Button
        label={invitation ? 'Make another invitation' : `Make an invitation for ${name}`} icon="personAdd"
        variant={invitation ? 'quiet' : 'secondary'} loading={busy}
        onPress={() => run(async () => setInvitation(await actions.childCreateInvitation(childId)))}
      />
    </View>
  );
}

function ReleaseDialog({ id, name, visible, onClose }: { id: string; name: string; visible: boolean; onClose: () => void }) {
  const router = useRouter();
  const toast = useToast();
  const { run, busy, error, clear } = useTask();
  const close = () => {
    clear();
    onClose();
  };
  return (
    <ConfirmDialog
      visible={visible} title={`Release ${name}’s account?`}
      message={`Another parent or guardian can then give permission and look after it, if ${name} agrees. You won’t be able to manage it, get a copy or delete it anymore. If you want a copy, get it first. If nobody gives permission in time, we still delete the account 30 days after you took yours back.`}
      confirmLabel="Release account" tone="danger" loading={busy} onCancel={close}
      onConfirm={() =>
        run(async () => {
          await actions.childRelease(id);
          close();
          toast.show({ message: `Done. Another guardian can look after ${name}’s account now.` });
          router.replace(routes.family);
        })
      }
    >
      <Problem message={error} />
    </ConfirmDialog>
  );
}

function WithdrawDialog({ id, name, visible, onClose }: { id: string; name: string; visible: boolean; onClose: () => void }) {
  const toast = useToast();
  const { run, busy, error, clear } = useTask();
  const close = () => {
    clear();
    onClose();
  };
  return (
    <ConfirmDialog
      visible={visible} title="Take back your permission?"
      message={`${name} loses access at once, and all their connections end. We delete their information within 30 days, unless you give permission again before then.`}
      confirmLabel="Take back permission" tone="danger" loading={busy} onCancel={close}
      onConfirm={() =>
        run(async () => {
          await actions.childRevokeConsent(id);
          close();
          toast.show({ message: `Done. ${name} no longer has access.` });
        })
      }
    >
      <Problem message={error} />
    </ConfirmDialog>
  );
}

const styles = StyleSheet.create({
  words: { gap: 12 },
  list: { gap: 12 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  fill: { flex: 1, minWidth: 0 },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});
