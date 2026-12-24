import { Redirect } from 'expo-router';
import { useState } from 'react';

import { actions, config, RESEND_SECONDS } from '@/data';
import { ERROR_TEXT } from '@/domain/errors';
import { EMAIL_CODE_LENGTH } from '@/domain/limits';
import { sameEmail } from '@/domain/text';
import { Problem } from '@/features/settings/parts';
import { ResendButton, useResendWait } from '@/features/settings/ResendButton';
import { useTask } from '@/features/settings/useTask';
import { useStartFlow } from '@/features/start/flow';
import { Button, CodeInput, Header, Screen, Text, TextField, useToast } from '@/ui/components';
import { routes } from '@/ui/routes';
import { useBack } from '@/features/start/useBack';

export default function Code() {
  const email = useStartFlow((s) => s.email);
  return email ? <EnterCode email={email} /> : <Redirect href={routes.email} />;
}

function EnterCode({ email }: { email: string }) {
  const signUp = useStartFlow((s) => s.purpose) === 'signUp';
  const back = useBack();
  const toast = useToast();
  const [code, setCode] = useState('');
  const [wait, startWait] = useResendWait(RESEND_SECONDS);
  const { run, busy, error, clear } = useTask();
  // The people who review the app for the stores cannot read our mail; their account has a password.
  const password = config.reviewEmail !== '' && sameEmail(email, config.reviewEmail);

  // The session decides which screen comes next.
  const submit = (typed: string) =>
    run(() => actions.submitCode(email, typed), (problem) => {
      if (problem === 'wrong_code') setCode('');
    });
  const resend = () =>
    run(async () => {
      await (signUp ? actions.requestSignUpCode(email) : actions.requestSignInCode(email));
      setCode('');
      startWait();
      toast.show({ message: 'We’ve sent another code.', tone: 'success' });
    });
  const change = (text: string) => {
    clear();
    setCode(text);
  };

  const wrong = error === ERROR_TEXT.wrong_code ? (password ? 'That password didn’t match.' : error) : undefined;
  const complete = password ? code !== '' : code.length === EMAIL_CODE_LENGTH;
  return (
    <Screen
      header={<Header onBack={back} />}
      footer={<Button label="Continue" loading={busy} disabled={!complete} onPress={() => void submit(code)} />}
    >
      <Text variant="title">{password ? 'Enter your password' : 'Check your email'}</Text>
      {password ? (
        <TextField
          label="Password" value={code} onChangeText={change} error={wrong} secureTextEntry autoFocus autoCapitalize="none"
          autoCorrect={false} textContentType="password" autoComplete="current-password" onSubmitEditing={() => void submit(code)}
        />
      ) : (
        <>
          <Text tone="muted">
            {signUp ? `We sent an ${EMAIL_CODE_LENGTH}-digit code to ${email}.` : `If ${email} has an account, an ${EMAIL_CODE_LENGTH}-digit code is on its way.`}
          </Text>
          <CodeInput value={code} onChange={change} onComplete={(full) => void submit(full)} error={wrong} disabled={busy} autoFocus />
        </>
      )}
      <Problem message={wrong ? undefined : error} />
      {password ? null : (
        <>
          <Text variant="caption" tone="muted">
            Nothing yet? It can take a minute. Have a look in spam, and check that the address is right.
          </Text>
          <ResendButton label="Send a new code" wait={wait} disabled={busy} onPress={() => void resend()} />
        </>
      )}
      <Button variant="quiet" label="Use a different address" disabled={busy} onPress={back} />
    </Screen>
  );
}
