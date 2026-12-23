import { useRouter } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { actions, useAccount } from '@/data';
import { LIMITS } from '@/domain/limits';
import { cleanText, textLength } from '@/domain/text';
import { AdultsOnly } from '@/features/family/AdultsOnly';
import { useConsent, type Consent } from '@/features/family/consent';
import { NOTICE, NOTICE_VERSION } from '@/features/family/notice';
import { PairingCode } from '@/features/family/PairingCode';
import { Page, Points, Problem, Rows, SiteRow, WaitingPage } from '@/features/settings/parts';
import { useTask } from '@/features/settings/useTask';
import { Banner, Button, Card, EmptyState, Text, TextField } from '@/ui/components';
import { routes } from '@/ui/routes';
import { useBack } from '@/ui/useBack';

const TITLE = 'Set up for a child';
/** `code` is null when this child had joined before: then nothing has to be typed. */
interface Enrolled { id: string; name: string; email: string; code: string | null }

/** Notice first, then permission, then the child's email. */
export default function FamilyStartScreen() {
  const account = useAccount();
  const current = useConsent((s) => s.current);
  const [joined, setJoined] = useState<Enrolled>();
  if (!account) return <WaitingPage title={TITLE} />;
  if (account.profile.age_band !== 'adult') return <AdultsOnly title={TITLE} />;
  if (joined) return <Ready {...joined} />;

  const userId = account.profile.id;
  const mine = current?.userId === userId ? current : null;
  const start = (consent: Consent) => useConsent.setState({ current: { userId, consent, granted: false } });
  if (!mine) return <Notice onStarted={start} />;
  if (mine.consent.mode === 'unavailable') return <Unavailable />;
  if (!mine.granted) return <Permission consent={mine.consent} />;
  return <Enroll consentId={mine.consent.consent_id} onDone={setJoined} />;
}

function Notice({ onStarted }: { onStarted: (consent: Consent) => void }) {
  const back = useBack();
  const { run, busy, error } = useTask();
  return (
    <Page title={TITLE} subtitle="A notice for parents and guardians">
      <Text>Please read this first. It says what we would collect from your child, and what you can do.</Text>
      {NOTICE.map((part) => (
        <View key={part.title} style={styles.part}>
          <Text variant="heading">{part.title}</Text>
          <Text>{part.text}</Text>
        </View>
      ))}
      <Rows><SiteRow page="privacy" title="Read the full privacy policy" icon="lock" /></Rows>
      <Text variant="caption" tone="muted">Notice version {NOTICE_VERSION}</Text>
      <Problem message={error} />
      <Text>By going on, you confirm that you are the child’s parent or legal guardian.</Text>
      <Button
        label="I’ve read this, go on" loading={busy}
        onPress={() => run(async () => onStarted(await actions.consentStart(NOTICE_VERSION)))}
      />
      <Button label="Not now" variant="quiet" disabled={busy} onPress={back} />
    </Page>
  );
}

function Unavailable() {
  const router = useRouter();
  const close = () => {
    router.replace(routes.family);
    useConsent.setState({ current: null });
  };
  return (
    <Page title={TITLE}>
      <EmptyState
        illustration="guardian" title="Accounts for 12-year-olds aren’t open yet"
        message="We’ll only open them once we can properly check that a parent or guardian agrees. That check isn’t running yet, so there’s nothing more you need to do."
        action={{ label: 'Back to Family', onPress: close }}
      />
      <Points
        items={[
          { icon: 'shield', text: 'We haven’t collected anything about your child.' },
          { icon: 'clock', text: 'From 13, they can make their own account, with extra protection for teens.' },
        ]}
      />
    </Page>
  );
}

const POLL_MS = 5000;

function Permission({ consent }: { consent: Consent }) {
  const { run, busy, error } = useTask();
  const [answer, setAnswer] = useState<'pending' | 'declined'>('pending');
  const [visited, setVisited] = useState(false);
  const { consent_id: id, mode, url } = consent;

  const check = useCallback(async () => {
    const { status } = await actions.consentStatus(id);
    if (status === 'granted') useConsent.setState((s) => (s.current ? { current: { ...s.current, granted: true } } : s));
    else setAnswer(status === 'pending' ? 'pending' : 'declined');
  }, [id]);

  // The answer comes from the check itself, a moment after it is finished in the browser.
  useEffect(() => {
    if (!visited || answer === 'declined') return;
    const timer = setInterval(() => void check().catch(() => undefined), POLL_MS);
    return () => clearInterval(timer);
  }, [visited, answer, check]);

  const restart = () => useConsent.setState({ current: null });

  if (answer === 'declined') {
    return (
      <Page title={TITLE}>
        <EmptyState
          illustration="guardian" title="We couldn’t confirm your permission"
          message="No account was opened, and we collected nothing from your child. You can start again whenever you like."
          action={{ label: 'Start again', onPress: restart }}
        />
      </Page>
    );
  }

  return (
    <Page title={TITLE}>
      <Text variant="title">Your permission</Text>
      {mode === 'test' ? (
        <>
          <Banner
            tone="warning" title="Test mode"
            message="This is a development server. Nobody is checked here, and this button doesn’t exist in the released app."
          />
          <Problem message={error} />
          <Button
            label="Give test permission" loading={busy}
            onPress={() =>
              run(async () => {
                await actions.consentTestApprove(id);
                await check();
              })
            }
          />
        </>
      ) : (
        <>
          <Text>
            We need to be sure that an adult is saying yes. A company that does such checks for us will ask you a few
            things on its own page. We only learn whether it worked.
          </Text>
          {visited ? (
            <Banner title="Waiting for the answer" message="This can take a minute. You can leave this page open." />
          ) : null}
          <Problem message={error} />
          <Button
            label={visited ? 'Open the check again' : 'Open the check'} variant={visited ? 'secondary' : 'primary'} disabled={busy || !url}
            onPress={() =>
              run(async () => {
                setVisited(true);
                await WebBrowser.openBrowserAsync(url ?? '');
                await check();
              })
            }
          />
          {visited ? <Button label="Check now" icon="refresh" loading={busy} onPress={() => run(check)} /> : null}
        </>
      )}
      <Button label="Stop here" variant="quiet" disabled={busy} onPress={restart} />
    </Page>
  );
}

function Enroll({ consentId, onDone }: { consentId: string; onDone: (child: Enrolled) => void }) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [shown, setShown] = useState(false);
  const [refused, setRefused] = useState<string>();
  const { run, busy, error } = useTask();

  const nameProblem =
    textLength(name) === 0
      ? 'Please enter a name.'
      : textLength(name) > LIMITS.displayName
        ? `Please keep it to ${LIMITS.displayName} characters.`
        : undefined;
  const emailProblem = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) ? undefined : 'Please enter your child’s email address.';

  const save = async () => {
    setShown(true);
    setRefused(undefined);
    if (nameProblem || emailProblem) return;
    await run(
      async () => {
        const { enrollment_id: id, pairing_code: code } = await actions.childEnroll(consentId, email, cleanText(name));
        onDone({ id, code: code ?? null, name: cleanText(name), email: email.trim().toLowerCase() });
        useConsent.setState({ current: null });
      },
      (code) => {
        if (code !== 'not_allowed') return false;
        setRefused('This address can’t be used. It has to be your child’s own, not yours.');
        return true;
      },
    );
  };

  return (
    <Page title={TITLE}>
      <Banner tone="success" message="Thank you. We have your permission." />
      <Text variant="title">About your child</Text>
      <TextField
        label="Child’s name" helper="A first name or nickname is enough. They can change it." value={name} onChangeText={setName}
        limit={LIMITS.displayName} error={shown ? nameProblem : undefined} autoCapitalize="words" autoComplete="off" returnKeyType="next"
      />
      <TextField
        label="Child’s email" helper="Their own address. They’ll get their sign-in codes there." value={email}
        onChangeText={(text) => {
          setRefused(undefined);
          setEmail(text);
        }}
        error={refused ?? (shown ? emailProblem : undefined)}
        keyboardType="email-address" autoCapitalize="none" autoCorrect={false} autoComplete="off" returnKeyType="done"
        onSubmitEditing={() => void save()}
      />
      <Problem message={error} />
      <Button label="Save" loading={busy} onPress={() => void save()} />
    </Page>
  );
}

function Ready({ id, name, email, code }: Enrolled) {
  const router = useRouter();
  return (
    <Page title={TITLE}>
      <EmptyState
        illustration="guardian" title={code ? `${name} can join now` : `${name} can use The Note again`}
        message={code ? undefined : `They just sign in with ${email}.`}
        action={{ label: `Open ${name}’s page`, onPress: () => router.replace(routes.child(id)) }}
      />
      {code ? (
        <>
          <PairingCode enrollmentId={id} childName={name} code={code} />
          <Card variant="sunken" style={styles.steps}>
            <Text variant="subheading" accessibilityRole="header">On {name}’s phone, within 30 days</Text>
            <Text>1. Install The Note and choose to make an account.</Text>
            <Text>2. Enter {name}’s real birth month.</Text>
            <Text>3. Enter {email} and the code that arrives there.</Text>
            <Text>4. The app asks {name} whether you’re the one who looks after the account. {name} says yes and types the code above.</Text>
            <Text tone="muted">Did {name} already have an account? Then they just sign in, say yes and type the code.</Text>
          </Card>
        </>
      ) : null}
      <Text tone="muted">
        A good moment to talk: write only to people you know, never share a code or a secret with a stranger, and tell you if
        something feels wrong.
      </Text>
    </Page>
  );
}

const styles = StyleSheet.create({ part: { gap: 4 }, steps: { gap: 6 } });
