import { useState } from 'react';

import { actions, useSession } from '@/data';
import { EMAIL_CODE_LENGTH } from '@/domain/limits';
import { sameEmail } from '@/domain/text';
import { Page, Points, Problem } from '@/features/settings/parts';
import { ResendButton, useResendWait } from '@/features/settings/ResendButton';
import { useTask } from '@/features/settings/useTask';
import { Button, CodeInput, Text, TextField, useToast } from '@/ui/components';
import { useBack } from '@/features/start/useBack';

/** Both mailboxes answer, so nobody can move the account with only one of them. */
export default function EmailScreen() {
  const back = useBack();
  const toast = useToast();
  const { email } = useSession();
  const [address, setAddress] = useState('');
  const [problem, setProblem] = useState<string>();
  const [sentTo, setSentTo] = useState<string>();
  const [oldCode, setOldCode] = useState('');
  const [newCode, setNewCode] = useState('');
  const [wait, startWait] = useResendWait();
  const { run, busy, error, clear } = useTask();

  const emptyCodes = () => {
    setOldCode('');
    setNewCode('');
  };
  const send = () => {
    const newEmail = address.trim();
    if (email && sameEmail(newEmail, email)) return setProblem('That’s the address you already use.');
    void run(
      async () => {
        await actions.requestEmailChange(newEmail);
        emptyCodes();
        setSentTo(newEmail);
        startWait();
      },
      (code) => {
        if (code === 'invalid_input') setProblem('Please check the address. It should look like name@example.com.');
        return code === 'invalid_input';
      },
    );
  };
  const confirm = () =>
    run(
      async () => {
        const { othersSignedOut } = await actions.confirmEmailChange({ newEmail: sentTo ?? '', oldCode, newCode });
        const changed = `From now on you sign in with ${sentTo}.`;
        toast.show(othersSignedOut
          ? { message: changed, tone: 'success' }
          : { message: `${changed} Your other devices are still signed in. You can sign them out under Devices.` });
        back();
      },
      (code) => {
        if (code === 'wrong_code') emptyCodes();
      },
    );

  if (sentTo === undefined) {
    return (
      <Page
        title="Change your email"
        footer={
          <>
            <Problem message={error} />
            <Button label="Email me both codes" icon="envelope" loading={busy} disabled={address.trim() === ''} onPress={send} />
          </>
        }
      >
        <Text>You sign in with {email}. We’ll send one code there and one to your new address, and you’ll enter both.</Text>
        <Points
          items={[
            { icon: 'envelopeOpen', text: 'You need to be able to open both mailboxes. That way nobody else can move your account.' },
            { icon: 'clock', text: 'Do this before you lose the old address. Afterwards we can’t send a code there.' },
          ]}
        />
        <TextField
          label="New email" value={address} error={problem} autoCapitalize="none" autoCorrect={false} autoComplete="email"
          textContentType="emailAddress" keyboardType="email-address" inputMode="email" returnKeyType="go"
          onSubmitEditing={address.trim() === '' ? undefined : send}
          onChangeText={(text) => {
            setProblem(undefined);
            clear();
            setAddress(text);
          }}
        />
      </Page>
    );
  }

  const complete = oldCode.length === EMAIL_CODE_LENGTH && newCode.length === EMAIL_CODE_LENGTH;
  const typing = (set: (code: string) => void) => (code: string) => {
    clear();
    set(code);
  };
  return (
    <Page
      title="Change your email"
      footer={
        <>
          <Problem message={error} />
          <Button label="Change my email" loading={busy} disabled={!complete} onPress={() => void confirm()} />
        </>
      }
    >
      <Text tone="muted">We sent two {EMAIL_CODE_LENGTH}-digit codes. They work for 10 minutes. Nothing changes until both are right.</Text>
      <CodeInput autoFocus label={`Code from ${email}`} value={oldCode} onChange={typing(setOldCode)} disabled={busy} />
      <CodeInput label={`Code from ${sentTo}`} value={newCode} onChange={typing(setNewCode)} disabled={busy} />
      <Text variant="caption" tone="muted">Nothing yet? It can take a minute. Have a look in spam in both mailboxes.</Text>
      <ResendButton label="Send new codes" wait={wait} disabled={busy} onPress={send} />
      <Button
        variant="quiet" label="Use a different address" disabled={busy}
        onPress={() => {
          clear();
          setSentTo(undefined);
        }}
      />
    </Page>
  );
}
