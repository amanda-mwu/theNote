import { useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { actions, config, useAge, useSession } from '@/data';
import { ageBand } from '@/domain/age';
import type { AvatarId, StationeryId } from '@/domain/catalog';
import { LIMITS } from '@/domain/limits';
import { cleanName } from '@/domain/text';
import { GuardianCode } from '@/features/family/GuardianCode';
import { nameError } from '@/features/people/names';
import { Problem, Section, SiteLinks } from '@/features/settings/parts';
import { useTask } from '@/features/settings/useTask';
import { BirthMonth, birthMonthText, NO_BIRTH_MONTH } from '@/features/start/BirthMonth';
import { setStartFlow } from '@/features/start/flow';
import { Guardians, type Offer } from '@/features/start/Guardians';
import { signOut } from '@/features/start/signOut';
import { AvatarPicker, Button, Header, IconButton, Screen, StationeryPicker, Text, TextField } from '@/ui/components';
import { routes } from '@/ui/routes';
import { useRun } from '@/ui/useRun';

/** When a parent has set this up, the child says first whether that is really their parent, and types the parent’s code. */
export default function Profile() {
  const { enrollments } = useSession();
  const { run, busy } = useRun();
  const [guardian, setGuardian] = useState<Offer>();
  // An offer can disappear while the screen is open. Then the question comes back.
  const agreed = enrollments.find((e) => e.enrollment_id === guardian?.enrollment_id);
  if (enrollments.length > 0 && !agreed) {
    return (
      <Screen header={<Header title="Who looks after you?" />}>
        <Guardians offers={enrollments} busy={busy} onAccept={setGuardian} onStop={() => void run(signOut)} />
      </Screen>
    );
  }
  return <AboutYou key={agreed?.enrollment_id} guardian={agreed} onBack={agreed ? () => setGuardian(undefined) : undefined} />;
}

function AboutYou({ guardian, onBack }: { guardian: Offer | undefined; onBack: (() => void) | undefined }) {
  const router = useRouter();
  const { email } = useSession();
  // Unknown when the app was closed after the code: the answer is not stored, so it is asked again.
  const answered = useAge().birthMonth;
  const [name, setName] = useState(guardian?.display_name ?? '');
  const [avatar, setAvatar] = useState<AvatarId | null>(null);
  const [paper, setPaper] = useState<StationeryId>('meadow');
  const [birth, setBirth] = useState(NO_BIRTH_MONTH);
  const [checked, setChecked] = useState(false);
  const [refused, setRefused] = useState(false);
  const { run, busy, error, clear } = useTask();
  // The code is checked with the profile. A wrong one brings the question back and keeps what was filled in.
  const [code, setCode] = useState<string>();
  const [wrong, setWrong] = useState(0);

  const birthMonth = answered ?? birthMonthText(birth);
  const nameProblem = nameError(name, LIMITS.displayName, 'What should people call you?');

  const create = (pairingCode = code) => {
    setChecked(true);
    setRefused(false);
    if (nameProblem || !avatar || !birthMonth) return;
    const enrollmentId = ageBand(birthMonth) === 'child' ? guardian?.enrollment_id : undefined;
    void run(
      async () => {
        setStartFlow({ welcoming: true });
        try {
          await actions.createProfile({ displayName: cleanName(name), avatar, birthMonth, ...(enrollmentId && pairingCode ? { enrollmentId, pairingCode } : {}) });
        } catch (problem) {
          setStartFlow({ welcoming: false });
          throw problem;
        }
        // Not worth an error: the paper can be chosen again in the settings.
        if (paper !== 'meadow') await actions.setPreferences({ stationery: paper }).catch(() => undefined);
      },
      (problem) => {
        if (problem === 'wrong_code' && guardian) {
          setCode(undefined);
          setWrong((tries) => tries + 1);
          return true;
        }
        setRefused(problem === 'not_allowed');
        return problem === 'not_allowed';
      },
    );
  };
  if (guardian && code === undefined) {
    return (
      <Screen header={<Header title="Is it really them?" onBack={onBack} />}>
        <GuardianCode
          key={wrong} guardian={guardian} wrong={wrong} busy={busy} confirmLabel="Continue" onStop={() => void run(signOut)}
          onSubmit={(typed) => {
            setCode(typed);
            if (checked) create(typed); // filled in before, only the code was wrong
          }}
        />
      </Screen>
    );
  }
  const incomplete = checked && (nameProblem || !avatar || !birthMonth);
  const contact = config.supportEmail || 'us. You’ll find how behind the question mark at the top';
  const refusal = `We can’t make an account with this address. If you think that’s a mistake, please write to ${contact}.`;

  return (
    <Screen
      header={
        <Header
          title="A little about you" onBack={onBack}
          actions={<IconButton icon="help" label="Help and contact" onPress={() => router.push(routes.help)} />}
        />
      }
      footer={
        <>
          <Problem message={refused ? refusal : (error ?? (incomplete ? 'Something is still missing above.' : undefined))} />
          <Button label="Agree and continue" loading={busy} onPress={() => create()} />
        </>
      }
    >
      <TextField
        label="Your name" helper="The people you connect with see this. A first name is plenty." value={name} limit={LIMITS.displayName}
        error={checked ? nameProblem : undefined} autoComplete="given-name" textContentType="givenName"
        onChangeText={(text) => {
          clear();
          setName(text);
        }}
      />
      <Section title="Pick a picture">
        {checked && !avatar ? <Problem message="Choose the one that feels like you." /> : null}
        <AvatarPicker value={avatar} onChange={setAvatar} />
      </Section>
      {answered ? null : (
        <Section title="When were you born?" subtitle="Only the month and year, to set your age group. Nobody else sees it.">
          <BirthMonth value={birth} onChange={setBirth} error={checked && !birthMonth ? 'Please check the month and year.' : undefined} />
        </Section>
      )}
      <Section title="Your favorite paper" subtitle="You can choose another for every letter.">
        <StationeryPicker value={paper} onChange={setPaper} />
      </Section>
      <View>
        <Text variant="caption" tone="muted" align="center">By continuing you agree to the terms and the guidelines.</Text>
        <SiteLinks
          pages={[
            { page: 'terms', title: 'Terms of use' }, { page: 'guidelines', title: 'Community guidelines' },
            { page: 'privacy', title: 'Privacy policy' },
          ]}
        />
      </View>
      <Text variant="caption" tone="muted" align="center">Signed in as {email}</Text>
      <Button variant="quiet" label="Use a different address" disabled={busy} onPress={() => void run(actions.discardSignup)} />
    </Screen>
  );
}
