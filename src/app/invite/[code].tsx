import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';

import { actions, useAccount, useSession } from '@/data';
import { groupCode, readInviteCode } from '@/features/people/codes';
import { setPendingInvite } from '@/features/people/pendingInvite';
import { Page, Points, Problem, WaitingPage } from '@/features/settings/parts';
import { useTask } from '@/features/settings/useTask';
import { Banner, Button, EmptyState, ErrorState, useToast } from '@/ui/components';
import { routes } from '@/ui/routes';
import { useBack } from '@/ui/useBack';

const TITLE = 'Invitation';

/** Where somebody without an open account carries on. Home is closed to them, so going there would do nothing. */
const CONTINUE = {
  signedOut: '/welcome', needsProfile: '/profile', childEnrolled: '/profile', consentRequired: '/permission', suspended: '/paused',
  ready: '/terms',
} as const;

/** Opened by a link, a QR picture or a typed code. Nothing is sent before the person agrees. */
export default function InviteScreen() {
  const router = useRouter();
  const back = useBack();
  const params = useLocalSearchParams<{ code: string }>();
  const code = readInviteCode(params.code ?? '');
  const { state, needsTerms } = useSession();
  const account = useAccount();
  const { run, busy, error } = useTask();
  const toast = useToast();
  const [sent, setSent] = useState<{ requestId: string; otherIsAdult: boolean | null }>();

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
          illustration="leaveNote"
          title="Someone invited you to The Note"
          message="Sign in or make an account first. We’ll keep the invitation ready while the app is open."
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

  if (sent) {
    return (
      <Page title={TITLE}>
        <EmptyState
          illustration="ownTime"
          title="Your request is on its way"
          message={
            account.profile.age_band === 'child'
              ? `The other person and ${account.guardian?.display_name ?? 'your parent or guardian'} both need to say yes. Then you can write to each other.`
              : 'Once they accept, you can write to each other. There’s nothing else to do.'
          }
          action={{ label: 'Done', onPress: () => router.replace(routes.people) }}
        />
        {/* Only minors are told. */}
        {sent.otherIsAdult ? (
          <>
            <Banner
              tone="warning" title="The code came from an adult"
              message="Is that who you expected? If not, take your request back and tell an adult you trust."
            />
            <Problem message={error} />
            <Button
              label="Take my request back" variant="secondary" loading={busy}
              onPress={() =>
                run(async () => {
                  await actions.cancelRequest(sent.requestId);
                  toast.show({ message: 'Request taken back.' });
                  router.replace(routes.people);
                })
              }
            />
          </>
        ) : null}
      </Page>
    );
  }

  return (
    <Page title={TITLE}>
      <EmptyState
        illustration="leaveNote"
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
        onPress={() =>
          run(async () => {
            setSent(await actions.redeemInvitation(code));
          })
        }
      />
      <Button label="Not now" variant="quiet" disabled={busy} onPress={back} />
    </Page>
  );
}
