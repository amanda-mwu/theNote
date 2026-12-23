import * as Clipboard from 'expo-clipboard';
import { useState } from 'react';
import { Share, StyleSheet, View } from 'react-native';

import { actions } from '@/data';
import type { Profile } from '@/domain/types';
import { Button, Card, ConfirmDialog, SwitchRow, Text, useToast } from '@/ui/components';

import { Problem, Rows, Section } from './parts';
import { useTask } from './useTask';

/** Adults only: the server gives nobody else a Note ID. */
export function NoteIdSection({ profile }: { profile: Profile }) {
  const toast = useToast();
  const [asking, setAsking] = useState(false);
  const rotate = useTask();
  const lookup = useTask();
  const id = profile.note_id;

  if (!id) {
    return (
      <Section title="Note ID">
        <Card variant="sunken">
          <Text>Note IDs are for adults. You connect by invitation, so nobody can look you up.</Text>
        </Card>
      </Section>
    );
  }

  const copy = async () => {
    await Clipboard.setStringAsync(id);
    toast.show({ message: 'Note ID copied.', tone: 'success' });
  };
  const share = async () => {
    try {
      await Share.share({ message: `My Note ID on The Note is ${id}.` });
    } catch {
      toast.show({ message: 'Sharing isn’t available here. You can copy it instead.', tone: 'error' });
    }
  };

  return (
    <Section title="Note ID" subtitle="Give it to an adult you know, so they can ask to write to you. You still decide.">
      <Card style={styles.card}>
        <Text
          variant="title" align="center" selectable accessibilityRole="text"
          accessibilityLabel={`Your Note ID: ${id.split('').join(' ')}`}
        >
          {id}
        </Text>
        <View style={styles.buttons}>
          <Button label="Copy" icon="copy" size="inline" variant="secondary" accessibilityLabel="Copy Note ID" onPress={copy} />
          <Button label="Share" icon="share" size="inline" variant="secondary" accessibilityLabel="Share Note ID" onPress={share} />
          <Button
            label="Get a new one" icon="refresh" size="inline" variant="quiet" accessibilityLabel="Get a new Note ID"
            onPress={() => setAsking(true)}
          />
        </View>
      </Card>
      <Problem message={lookup.error} />
      <Rows>
        <SwitchRow
          title="Receive requests by Note ID" value={profile.note_id_lookup} disabled={lookup.busy}
          subtitle="When off, nobody can reach you with it, and nobody can tell it’s off."
          onValueChange={(enabled) => void lookup.run(() => actions.setNoteIdLookup(enabled))}
        />
      </Rows>
      <ConfirmDialog
        visible={asking} title="Get a new Note ID?"
        message={`${id} stops working at once. People you’re connected with stay connected.`}
        confirmLabel="Get a new one" cancelLabel="Keep this one" loading={rotate.busy}
        onCancel={() => setAsking(false)}
        onConfirm={() =>
          rotate.run(async () => {
            await actions.rotateNoteId();
            setAsking(false);
            toast.show({ message: 'You have a new Note ID.', tone: 'success' });
          })
        }
      >
        <Problem message={rotate.error} />
      </ConfirmDialog>
    </Section>
  );
}

const styles = StyleSheet.create({
  card: { gap: 12 },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8 },
});
