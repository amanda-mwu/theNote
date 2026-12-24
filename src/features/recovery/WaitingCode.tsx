import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Icon } from '@/art';
import { actions, keychain, useAccount } from '@/data';
import { Problem } from '@/features/settings/parts';
import { useTask } from '@/features/settings/useTask';
import { Button, Card, ConfirmDialog, Text, useToast } from '@/ui/components';
import { useTheme } from '@/ui/theme';

import { sinceOrFrom } from './code';

/** The random id of the last code that the person knew about, on this device. It says nothing about the code. */
const KEY = 'thenote.knownRecovery';

/** On Notes, so that nobody can make a code behind the person's back. Also when it works already: some people open the app only later. */
export function WaitingCode() {
  const waiting = useAccount()?.recovery_waiting ?? null;
  const { colors } = useTheme();
  const toast = useToast();
  const [known, setKnown] = useState<string | null>();
  const [asking, setAsking] = useState(false);
  // Stays while the dialog is open, also when a sync brings the news that the code is gone.
  const [subject, setSubject] = useState(waiting);
  if (waiting && waiting.id !== subject?.id) setSubject(waiting);
  const { run, busy, error, clear } = useTask();

  useEffect(() => {
    let current = true;
    // Unreadable counts as unknown: better one question too many.
    keychain.get(KEY).catch(() => null).then((id) => current && setKnown((now) => now ?? id));
    return () => {
      current = false;
    };
  }, []);

  if (!subject || known === undefined || (!asking && (!waiting || waiting.id === known))) return null;
  const mine = () => {
    setKnown(subject.id);
    keychain.set(KEY, subject.id).catch(() => undefined);
  };
  const undo = () =>
    run(async () => {
      await actions.disownRecoveryCode();
      setAsking(false);
      toast.show({ message: 'The code is gone and your other devices are signed out.', tone: 'success' });
    });
  return (
    <Card variant="raised" style={styles.card}>
      <View style={styles.head}>
        <Icon name="lock" color={colors.primary} />
        <Text style={styles.words}>A recovery code was made for your account. {sinceOrFrom(subject.works_from)}</Text>
      </View>
      <Button variant="secondary" label="It was me" onPress={mine} />
      <Button
        variant="quiet" label="It wasn’t me"
        onPress={() => {
          clear();
          setAsking(true);
        }}
      />
      <ConfirmDialog
        visible={asking} title="Then let’s undo it."
        message="Whoever made it may be able to read your email, so please change the password of your mailbox too. If you had a recovery code of your own, it ends as well. You can make a new one."
        confirmLabel="Remove it and sign out my other devices" cancelLabel="Not now" loading={busy} onConfirm={() => void undo()}
        onCancel={() => setAsking(false)}
      >
        <Problem message={error} />
      </ConfirmDialog>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: 10 },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  words: { flex: 1 },
});
