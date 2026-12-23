import { useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { EnvelopeArt } from '@/art';
import { actions, useAccount } from '@/data';
import type { InvitationWithCode } from '@/domain/types';
import { readInviteCode, readNoteId } from '@/features/people/codes';
import { InvitationCard } from '@/features/people/InvitationCard';
import { Page, Points, Problem, WaitingPage } from '@/features/settings/parts';
import { useTask } from '@/features/settings/useTask';
import { Banner, Button, EmptyState, SegmentedControl, Text, TextField } from '@/ui/components';
import { routes } from '@/ui/routes';

type Way = 'invite' | 'code' | 'noteId';
const TITLE = 'Add someone';

export default function AddPersonScreen() {
  const account = useAccount();
  const [way, setWay] = useState<Way>('invite');
  // Kept here, so that looking at another tab does not lose a code that cannot be shown again.
  const [invitation, setInvitation] = useState<InvitationWithCode>();
  if (!account) return <WaitingPage title={TITLE} />;

  if (account.profile.age_band === 'child') {
    return (
      <Page title={TITLE}>
        <EmptyState
          illustration="guardian"
          title="Your parent or guardian does this"
          message={`${account.guardian?.display_name ?? 'They'} can make an invitation for you in their own app, and says yes to each new person.`}
        />
      </Page>
    );
  }

  const adult = account.profile.age_band === 'adult';
  return (
    <Page title={TITLE}>
      <SegmentedControl<Way>
        label="How to add someone"
        value={way}
        onChange={setWay}
        options={[
          { value: 'invite', label: 'Invite' },
          { value: 'code', label: 'I have a code' },
          ...(adult ? [{ value: 'noteId' as const, label: 'Note ID' }] : []),
        ]}
      />
      {way === 'invite' ? <Invite invitation={invitation} onMade={setInvitation} /> : null}
      {way === 'code' ? <EnterCode /> : null}
      {way === 'noteId' && adult ? <EnterNoteId /> : null}
    </Page>
  );
}

function Invite({ invitation, onMade }: { invitation: InvitationWithCode | undefined; onMade: (i: InvitationWithCode) => void }) {
  const { run, busy, error } = useTask();
  const account = useAccount();
  const make = () => run(async () => onMade(await actions.createInvitation()));
  return (
    <View style={styles.part}>
      {invitation ? (
        <InvitationCard invitation={invitation} />
      ) : (
        <>
          {account ? (
            <View style={styles.envelope} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
              <EnvelopeArt side="front" width={190} name="For you" {...account.preferences} />
            </View>
          ) : null}
          <Text variant="heading">Invite one person you know</Text>
          <Points
            items={[
              { icon: 'share', text: 'Send them a code, a link, or show them the QR picture.' },
              { icon: 'clock', text: 'It works once and lasts 7 days.' },
              { icon: 'check', text: 'You’ll be asked before you’re connected.' },
            ]}
          />
        </>
      )}
      <Problem message={error} />
      <Button
        label={invitation ? 'Make another invitation' : 'Make an invitation'}
        variant={invitation ? 'quiet' : 'primary'}
        loading={busy}
        onPress={make}
      />
    </View>
  );
}

function EnterCode() {
  const router = useRouter();
  const [text, setText] = useState('');
  const [error, setError] = useState<string>();
  const next = () => {
    const code = readInviteCode(text);
    if (code) router.push(routes.invite(code));
    else setError('An invitation code has 10 letters and numbers. Please check it.');
  };
  return (
    <View style={styles.part}>
      <Text variant="heading">Someone gave you a code</Text>
      <TextField
        label="Invitation code" helper="You can also paste the whole message." error={error}
        value={text}
        onChangeText={(value) => {
          setError(undefined);
          setText(value);
        }}
        autoCapitalize="characters" autoCorrect={false} autoComplete="off" returnKeyType="next" onSubmitEditing={next}
      />
      <Button label="Continue" disabled={!text.trim()} onPress={next} />
    </View>
  );
}

function EnterNoteId() {
  const { run, busy, error } = useTask();
  const [text, setText] = useState('');
  const [problem, setProblem] = useState<string>();
  const [asked, setAsked] = useState(false);
  const send = () => {
    const id = readNoteId(text);
    if (!id) {
      setProblem('A Note ID looks like NOTE-7K3P9M. Please check it.');
      return;
    }
    return run(async () => {
      await actions.requestByNoteId(id);
      setText('');
      setAsked(true);
    });
  };
  return (
    <View style={styles.part}>
      <Text variant="heading">Ask with their Note ID</Text>
      <Text tone="muted">Adults have a Note ID. They can find theirs in Settings, under Account.</Text>
      <TextField
        label="Note ID" placeholder="NOTE-7K3P9M" error={problem}
        value={text}
        onChangeText={(value) => {
          setProblem(undefined);
          setAsked(false);
          setText(value);
        }}
        autoCapitalize="characters" autoCorrect={false} autoComplete="off" returnKeyType="send" onSubmitEditing={send}
      />
      {/* One reply for every Note ID, so nobody can find out which ones exist. */}
      {asked ? (
        <Banner tone="success" message="If that Note ID belongs to someone who can receive requests, they’ll see yours." />
      ) : null}
      <Problem message={error} />
      <Button label="Send request" icon="send" loading={busy} disabled={!text.trim()} onPress={send} />
    </View>
  );
}

const styles = StyleSheet.create({ part: { gap: 16 }, envelope: { alignItems: 'center' } });
