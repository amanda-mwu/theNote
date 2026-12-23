import { useState } from 'react';

import { actions, useSession } from '@/data';
import { Rows, SiteRow } from '@/features/settings/parts';
import { Appeal } from '@/features/start/Appeal';
import { Guardians } from '@/features/start/Guardians';
import { Button, EmptyState, Header, Screen, SectionHeader, Text } from '@/ui/components';
import { useRun } from '@/ui/useRun';

/** A guardian has not agreed (any more), or the app store says this person is under 13. */
export default function Permission() {
  const { email, enrollments } = useSession();
  const { run, busy } = useRun();
  const [mistake, setMistake] = useState(false);
  const [checked, setChecked] = useState(false);
  const offered = enrollments.length > 0;
  const signOut = () => void run(actions.signOut);
  const check = () =>
    run(async () => {
      await actions.refreshSession();
      setChecked(true); // after a yes this screen is gone
    });
  return (
    <Screen header={offered ? <Header title="Who looks after you?" /> : undefined}>
      {offered ? (
        <>
          <Text tone="muted">Your account opens again once you’ve said who your parent or guardian is.</Text>
          <Guardians
            offers={enrollments} busy={busy} onStop={signOut}
            onAccept={(offer) => void run(() => actions.acceptGuardian(offer.enrollment_id))}
          />
        </>
      ) : (
        <EmptyState
          illustration="guardian"
          title="A parent or guardian needs to say yes"
          message="Your account is resting until they do. They can give permission under “Family” in their own settings. If they changed their mind, please talk with them."
          action={{ label: 'Check again', onPress: () => void check(), loading: busy }}
          secondaryAction={{ label: 'Sign out', onPress: signOut }}
        />
      )}
      {checked && !offered ? <Text tone="muted" align="center" accessibilityLiveRegion="polite">Permission isn’t there yet.</Text> : null}
      {mistake ? (
        <>
          <SectionHeader title="Tell us what’s wrong" />
          <Appeal
            helper="For example, if you are 13 or older and your app store has the wrong age."
            notAllowed="A parent or guardian looks after this account, so they are the one who can change this."
          />
        </>
      ) : (
        <Button variant="quiet" label="I think this is a mistake" onPress={() => setMistake(true)} />
      )}
      <Rows>
        <SiteRow page="support" title="Help and contact" icon="help" />
        <SiteRow page="privacy" title="Privacy policy" icon="lock" />
      </Rows>
      <Text variant="caption" tone="muted" align="center">Signed in as {email}</Text>
    </Screen>
  );
}
