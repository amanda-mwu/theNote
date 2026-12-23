import type { Href } from 'expo-router';
import { useState } from 'react';

import { useAccount } from '@/data';
import { usePendingInvite } from '@/features/people/pendingInvite';
import { setStartFlow } from '@/features/start/flow';
import { SafetyPoints } from '@/features/start/SafetyPoints';
import { Button, EmptyState, Header, Screen, Text } from '@/ui/components';
import { routes } from '@/ui/routes';

const finish = (next: Href | null = null) => setStartFlow({ welcoming: false, next });

export default function FirstSteps() {
  const account = useAccount();
  const invited = usePendingInvite() !== null;
  const [understood, setUnderstood] = useState(false);
  if (!account) return null;

  if (account.profile.age_band !== 'adult' && !understood) {
    return (
      <Screen header={<Header title="Before you start" />} footer={<Button label="Got it" onPress={() => setUnderstood(true)} />}>
        <Text>The Note is for people you already know. A few things keep it a good place:</Text>
        <SafetyPoints />
      </Screen>
    );
  }
  return (
    <Screen centered>
      <EmptyState
        illustration="yourPeople"
        title={`Welcome, ${account.profile.display_name}`}
        message={
          invited
            ? 'You came with an invitation. Let’s open it.'
            : 'Notes go between people who both said yes. Add someone now, or have a look around first.'
        }
        action={
          invited
            ? { label: 'Open the invitation', onPress: () => finish() }
            : { label: 'Add someone', onPress: () => finish(routes.addPerson) }
        }
        secondaryAction={{ label: 'Open a first letter', onPress: () => finish(routes.firstLetter) }}
      />
      {invited ? null : <Button variant="quiet" label="Look around" onPress={() => finish()} />}
      <Text variant="caption" tone="muted" align="center">
        Letters arrive without a sound, so nobody’s phone buzzes. They’re found whenever someone looks in.
      </Text>
    </Screen>
  );
}
