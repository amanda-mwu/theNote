import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';

import { EnvelopeArt } from '@/art';
import { actions, useAccount, useSession } from '@/data';
import { groupCode, readInviteCode } from '@/features/people/codes';
import { setPendingInvite } from '@/features/people/pendingInvite';
import { Page, Points, Problem, WaitingPage } from '@/features/settings/parts';
import { useTask } from '@/features/settings/useTask';
import { Banner, Button, EmptyState, ErrorState, Text } from '@/ui/components';
import { routes } from '@/ui/routes';
import { useBack } from '@/features/start/useBack';

const TITLE = 'Invitation';
/** Plain on purpose: this page doesn't know who the invitation is from. */
const ENVELOPE = <EnvelopeArt side="front" width={220} stationery="meadow" envelope="classic" name="For you" />;
const SOON = 'They’ll see your request the next time they open The Note. You could let them know.';

/** Where somebody without an open account carries on. Notes is closed to them, so going there would do nothing. */
const CONTINUE = {
  signedOut: routes.welcome, needsProfile: routes.profile, childEnrolled: routes.profile, consentRequired: routes.permission,
  suspended: routes.paused, ready: routes.terms,
};

/** Opened by a link, a QR picture or a typed code. Nothing is sent before the person agrees. */
export default function InviteScreen() {
  const router = useRouter();
  const back = useBack();
  const params = useLocalSearchParams<{ code: string }>();
  const code = readInviteCode(params.code ?? '');
  const { state, needsTerms } = useSession();
  const account = useAccount();
  const { run, busy, error } = useTask();
  const [step, setStep] = useState<'ask' | 'adult' | 'sent' | 'connected'>('ask');

  const ready = state === 'ready' && !needsTerms && account !== null;
  useEffect(() => {
    if (ready) setPendingInvite(null); // taken up here
  }, [ready]);

  if (state === 'loading' || (state === 'ready' && !needsTerms && !account)) return <WaitingPage title={TITLE} />;

  if (!code) {
    return (
      <Page title={TITLE}>
        <ErrorState
          title="This link isn’t complete"
          message="Ask the person for the code itself. It has 10 letters and numbers."
          onRetry={back} retryLabel="Go back"
        />
      </Page>
    );
  }

  if (!ready) {
    return (
      <Page title={TITLE}>
        <EmptyState
          illustration={ENVELOPE}
          title="Someone invited you to The Note"
          message="Sign in or make an account first. We’ll keep the invitation ready for a day."
          action={{
            label: 'Continue',
            onPress: () => {
              setPendingInvite(code);
              router.replace(CONTINUE[state]);
            },
          }}
        />
      </Page>
    );
  }

  const redeem = (adultConfirmed: boolean) => () =>
    run(async () => {
      const { ok, requestId } = await actions.redeemInvitation(code, { adultConfirmed });
      if (!ok) setStep('adult'); // a minor and an adult: nothing was sent yet
      else setStep(requestId === null ? 'connected' : 'sent');
    });

  if (step === 'adult') {
    return (
      <Page title={TITLE}>
        <EmptyState
          illustration="guardian"
          title="This invitation is from an adult. Do you know them in real life?"
          message="Say yes only if this is someone you and your family know, like a relative or a teacher. Not sure? Ask an adult you trust first. Nothing was sent, and we don’t tell them if you say no."
        />
        <Problem message={error} />
        <Button label="No, don’t connect" disabled={busy} onPress={() => router.replace(routes.people)} />
        <Button label="Yes, I know them" variant="quiet" loading={busy} onPress={redeem(true)} />
      </Page>
    );
  }

  if (step === 'connected') {
    return (
      <Page title={TITLE}>
        <EmptyState
          illustration="ownTime" title="You’re already connected"
          message="You and the person who gave you this code can write to each other."
          action={{ label: 'See your people', onPress: () => router.replace(routes.people) }}
        />
      </Page>
    );
  }

  if (step === 'sent') {
    return (
      <Page title={TITLE}>
        <EmptyState
          illustration="ownTime"
          title="Your request is on its way"
          message={
            account.profile.age_band === 'child'
              ? `The other person and ${account.guardian?.display_name ?? 'your parent or guardian'} both need to say yes. ${SOON}`
              : `Once they accept, you can write to each other. ${SOON}`
          }
          action={{ label: 'Start a first note', onPress: () => router.replace(routes.write()) }}
          secondaryAction={{ label: 'Done', onPress: () => router.replace(routes.people) }}
        />
        <Text variant="caption" tone="muted" align="center">A first note stays in your drafts until you’re connected.</Text>
      </Page>
    );
  }

  return (
    <Page title={TITLE}>
      <EmptyState
        illustration={ENVELOPE}
        title="Connect with the person who gave you this code?"
        message={`Code ${groupCode(code)}`}
      />
      <Points
        items={[
          { icon: 'people', text: 'They’ll see your name and picture, and decide whether to accept.' },
          { icon: 'check', text: 'The code works once. After this, nobody else can use it.' },
        ]}
      />
      {account.profile.age_band === 'adult' ? null : (
        <Banner
          tone="warning"
          title="Do you know this person in real life?"
          message="Only use a code from someone you know. If a stranger sent it, don’t use it, and tell an adult you trust."
        />
      )}
      <Problem message={error} />
      <Button
        label={account.profile.age_band === 'adult' ? 'Send request' : 'I know them, send request'}
        icon="send" loading={busy}
        onPress={redeem(false)}
      />
      <Button label="Not now" variant="quiet" disabled={busy} onPress={back} />
    </Page>
  );
}
