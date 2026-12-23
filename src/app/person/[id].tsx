import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { actions, personName, useAccount, usePerson } from '@/data';
import { BlockDialog, RemoveDialog } from '@/features/people/BoundaryDialogs';
import { isBlocked, labelText } from '@/features/people/labels';
import { PrivateDetails } from '@/features/people/PrivateDetails';
import { formatDate } from '@/features/settings/format';
import { Page, Rows, Section, WaitingPage } from '@/features/settings/parts';
import { Avatar, Banner, Button, EmptyState, ListRow, Text, useToast } from '@/ui/components';
import { routes } from '@/ui/routes';
import { useBack } from '@/ui/useBack';
import { useRun } from '@/ui/useRun';

/** `id` is the other person's user id. */
export default function PersonScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const back = useBack();
  const toast = useToast();
  const account = useAccount();
  const person = usePerson(id);
  const { run } = useRun();
  const [asking, setAsking] = useState<'none' | 'remove' | 'block'>('none');

  if (!account) return <WaitingPage title="" />;
  if (!person) {
    return (
      <Page title="Person">
        <EmptyState
          illustration="yourPeople" title="Nobody to show here"
          message="You’re not connected with this person, and you have no letters from each other."
          action={{ label: 'See your people', onPress: () => router.replace(routes.people) }}
        />
      </Page>
    );
  }

  const name = personName(person);
  const blocked = isBlocked(account, person.user_id);
  const close = () => setAsking('none');
  const unblock = () =>
    run(async () => {
      await actions.unblockUser(person.user_id);
      toast.show({ message: `${name} is unblocked. To write again, connect again.` });
    });

  return (
    <Page title="">
      <View style={styles.head}>
        <Avatar id={person.avatar} size={96} color={person.color} />
        <Text variant="title" align="center">{name}</Text>
        {person.nickname ? <Text tone="muted" align="center">Goes by {person.display_name}</Text> : null}
        <Text variant="caption" tone="muted" align="center">
          {[labelText(person), person.active ? `Connected since ${formatDate(person.created_at)}` : null].filter(Boolean).join(' · ')}
        </Text>
      </View>

      {blocked ? (
        <Banner
          tone="warning" icon="block" title={`You blocked ${name}`}
          message="They can’t write to you or send you requests."
          action={{ label: 'Unblock', onPress: unblock }}
        />
      ) : person.active ? null : (
        <Banner message={`You and ${name} aren’t connected anymore. Your letters are still here until you delete them.`} />
      )}

      {person.active ? (
        <Button label={`Write to ${name}`} icon="write" onPress={() => router.push(routes.write({ to: person.user_id }))} />
      ) : null}
      <Rows>
        <ListRow
          title="Your letters" subtitle={`Everything between you and ${name}`} icon="archive"
          onPress={() => router.push(routes.archive({ person: person.user_id }))}
        />
      </Rows>

      <PrivateDetails person={person} />

      <Section title="Boundaries">
        <Rows>
          <ListRow title={`Report ${name}`} icon="flag" onPress={() => router.push(routes.report({ person: person.user_id }))} />
          {person.active ? (
            <ListRow title="Remove connection" icon="minus" tone="danger" onPress={() => setAsking('remove')} />
          ) : null}
          {blocked ? null : (
            <ListRow title={`Block ${name}`} icon="block" tone="danger" onPress={() => setAsking('block')} />
          )}
        </Rows>
      </Section>

      <RemoveDialog id={person.id} name={name} visible={asking === 'remove'} onClose={close} onDone={back} />
      <BlockDialog id={person.user_id} name={name} visible={asking === 'block'} onClose={close} onDone={back} />
    </Page>
  );
}

const styles = StyleSheet.create({ head: { alignItems: 'center', gap: 6 } });
