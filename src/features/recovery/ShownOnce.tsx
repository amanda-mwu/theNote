import * as Clipboard from 'expo-clipboard';
import { usePreventRemove } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet } from 'react-native';

import { Page, Problem } from '@/features/settings/parts';
import { removeSharedFiles, shareRecoveryCode } from '@/features/settings/shareExport';
import { useTask } from '@/features/settings/useTask';
import { Banner, Button, Card, ConfirmDialog, Text } from '@/ui/components';
import { useBack } from '@/features/start/useBack';

import { asLines, asSpoken, asWord, recoveryFile } from './code';

/** iPhones empty the clipboard after this. */
const COPIED_FOR_MS = 10 * 60_000;

/** The only time the code can be seen. Every way out asks first, until the person says that they have kept it. */
export function ShownOnce({ code, worksFrom }: { code: string; worksFrom: string }) {
  const back = useBack();
  const [copied, setCopied] = useState(false);
  const [asking, setAsking] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const goOn = useRef<() => void>(undefined);
  const { run, busy, error } = useTask();
  const letGo = usePreventRemove(!leaving, ({ repeat }) => {
    goOn.current = repeat;
    setAsking(true);
  });
  useEffect(() => {
    removeSharedFiles();
    return removeSharedFiles;
  }, []);

  const copy = () =>
    run(async () => {
      setCopied(false);
      await Clipboard.setStringAsync(asWord(code), {
        // Android 13 and later: no preview, and keyboards should not offer it. iPhones: not to other devices, and not for long.
        android: { isSensitive: true }, ios: { localOnly: true, expiresAt: new Date(Date.now() + COPIED_FOR_MS) },
      });
      setCopied(true);
    });
  return (
    <Page
      title="Your recovery code"
      footer={
        <Button
          label="I’ve put it somewhere safe"
          onPress={() => {
            setLeaving(true);
            letGo();
            back();
          }}
        />
      }
    >
      <Banner news message={`This is the only time you’ll see it. It works from ${worksFrom}.`} />
      <Card variant="raised" style={styles.card}>
        <Text variant="title" align="center" selectable accessibilityRole="text" accessibilityLabel={asSpoken(code)}>{asLines(code)}</Text>
      </Card>
      <Button label="Copy code" icon="copy" variant="secondary" disabled={busy} onPress={() => void copy()} />
      {copied ? <Banner tone="success" message="Copied. Now put it somewhere safe." /> : null}
      <Button
        label="Save as a file" icon="share" variant="secondary" disabled={busy}
        onPress={() => void run(() => shareRecoveryCode(recoveryFile(code, worksFrom)))}
      />
      <Problem message={error} />
      <Text tone="muted">On paper is fine too. Don’t keep it in the mailbox you sign in with.</Text>
      <ConfirmDialog
        visible={asking} title="Leave without keeping it?" message="We can’t show it again, but you can make a new one."
        confirmLabel="Leave" cancelLabel="Stay here" onCancel={() => setAsking(false)}
        onConfirm={() => {
          setAsking(false);
          setLeaving(true);
          goOn.current?.();
        }}
      />
    </Page>
  );
}

const styles = StyleSheet.create({ card: { paddingVertical: 22 } });
