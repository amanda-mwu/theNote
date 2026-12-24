import { useState } from 'react';

import { actions, useSession } from '@/data';
import { GuardianCode } from '@/features/family/GuardianCode';
import { ReleaseSection } from '@/features/family/Release';
import { DeleteFlow } from '@/features/settings/DataFlows';
import { Rows, SiteRow } from '@/features/settings/parts';
import { useTask } from '@/features/settings/useTask';
import { Appeal } from '@/features/start/Appeal';
import { Guardians } from '@/features/start/Guardians';
import { UpdateNotice } from '@/features/start/UpdateNeeded';
import { signOut } from '@/features/start/signOut';
import { Button, EmptyState, Header, ListRow, Screen, SectionHeader, Text, useAnnounce } from '@/ui/components';
import { useHardwareBack } from '@/ui/useHardwareBack';
import { useRun } from '@/ui/useRun';

/** A guardian has not agreed (any more), or the app store says this person is under 13. */
export default function Permission() {
  const { email, enrollments, children } = useSession();
  const { run, busy } = useRun();
  const [mistake, setMistake] = useState(false);
  const [checked, setChecked] = useState(false);
  const [chosen, setChosen] = useState<string>();
  const [wrong, setWrong] = useState(0);
  const [deleting, setDeleting] = useState(false);
  const accepting = useTask();
  const guardian = enrollments.find((e) => e.enrollment_id === chosen);
  const back = () => {
    accepting.clear();
    setChosen(undefined);
    setDeleting(false);
  };
  useHardwareBack(() => {
    const inside = guardian !== undefined || deleting;
    if (inside) back();
    return inside;
  });
  const offered = enrollments.length > 0;
  const leave = () => void run(signOut);
  const notYet = checked && !offered ? 'Permission isn’t there yet.' : undefined;
  useAnnounce(notYet);
  const check = () =>
    run(async () => {
      setChecked(false); // so that the same answer is said again
      await actions.refreshSession();
      setChecked(true); // after a yes this screen is gone
    });
  if (deleting) {
    return <Screen header={<Header title="Delete my account" onBack={back} />}><DeleteFlow /></Screen>;
  }
  if (guardian) {
    return (
      <Screen header={<Header title="Is it really them?" onBack={back} />}>
        <GuardianCode
          key={wrong} guardian={guardian} wrong={wrong} busy={busy || accepting.busy} error={accepting.error} confirmLabel="Open my account"
          onStop={leave}
          onSubmit={(code) =>
            void accepting.run(
              () => actions.acceptGuardian(guardian.enrollment_id, code),
              (problem) => {
                if (problem !== 'wrong_code') return false;
                setWrong((tries) => tries + 1);
                return true;
              },
            )
          }
        />
      </Screen>
    );
  }
  return (
    <Screen header={offered ? <Header title="Who looks after you?" /> : undefined}>
      <UpdateNotice still="You can still write to our team, and delete your account." />
      {offered ? (
        <>
          <Text tone="muted">Your account opens again once you’ve said who your parent or guardian is.</Text>
          <Guardians
            offers={enrollments} busy={busy} onStop={leave}
            onAccept={(offer) => {
              setWrong(0);
              setChosen(offer.enrollment_id);
            }}
          />
        </>
      ) : (
        <EmptyState
          illustration="guardian"
          title="A parent or guardian needs to say yes"
          message="Your account is resting until they do. They can give permission under “Family” in their own settings. If they changed their mind, please talk with them."
          action={{ label: 'Check again', onPress: () => void check(), loading: busy }}
          secondaryAction={{ label: 'Sign out', onPress: leave }}
        />
      )}
      {notYet ? <Text tone="muted" align="center" accessibilityLiveRegion="polite">{notYet}</Text> : null}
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
      <ReleaseSection items={children} />
      <Rows>
        <SiteRow page="support" title="Help and contact" icon="help" />
        <SiteRow page="privacy" title="Privacy policy" icon="lock" />
        <ListRow title="Delete my account" icon="trash" tone="danger" onPress={() => setDeleting(true)} />
      </Rows>
      <Text variant="caption" tone="muted" align="center">Signed in as {email}</Text>
    </Screen>
  );
}
