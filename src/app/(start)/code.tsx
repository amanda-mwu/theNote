import { Redirect } from 'expo-router';
import { useEffect, useState } from 'react';

import { actions, config, RESEND_SECONDS } from '@/data';
import { ERROR_TEXT } from '@/domain/errors';
import { Problem } from '@/features/settings/parts';
import { useTask } from '@/features/settings/useTask';
import { useStartFlow } from '@/features/start/flow';
import { Button, CodeInput, Header, Screen, Text, TextField, useToast } from '@/ui/components';
import { routes } from '@/ui/routes';
import { useBack } from '@/ui/useBack';

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

export default function Code() {
  const email = useStartFlow((s) => s.email);
  return email ? <EnterCode email={email} /> : <Redirect href={routes.email} />;
}

function EnterCode({ email }: { email: string }) {
  const signUp = useStartFlow((s) => s.purpose) === 'signUp';
  const back = useBack();
  const toast = useToast();
  const [code, setCode] = useState('');
  const [wait, setWait] = useState<number>(RESEND_SECONDS);
  const { run, busy, error, clear } = useTask();
  // The people who review the app for the stores cannot read our mail; their account has a password.
  const password = config.reviewEmail !== '' && same(email, config.reviewEmail);

  const waiting = wait > 0;
  useEffect(() => {
    if (!waiting) return;
    const timer = setInterval(() => setWait((left) => Math.max(0, left - 1)), 1000);
    return () => clearInterval(timer);
  }, [waiting]);

  // The session decides which screen comes next.
  const submit = (typed: string) =>
    run(() => actions.submitCode(email, typed), (problem) => {
      if (problem === 'wrong_code') setCode('');
    });
  const resend = () =>
    run(async () => {
      await (signUp ? actions.requestSignUpCode(email) : actions.requestSignInCode(email));
      setWait(RESEND_SECONDS);
      toast.show({ message: 'We’ve sent another code.', tone: 'success' });
    });
  const change = (text: string) => {
    clear();
    setCode(text);
  };

  const wrong = error === ERROR_TEXT.wrong_code ? (password ? 'That password didn’t match.' : error) : undefined;
  const complete = password ? code !== '' : code.length === 6;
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
            {signUp ? `We sent a 6-digit code to ${email}.` : `If ${email} has an account, a 6-digit code is on its way.`}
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
          <Button
            variant="quiet" label={waiting ? `Send a new code in ${wait} s` : 'Send a new code'} accessibilityLabel="Send a new code"
            accessibilityHint={waiting ? 'Available in less than a minute' : undefined} disabled={waiting || busy} onPress={() => void resend()}
          />
        </>
      )}
      <Button variant="quiet" label="Use a different address" disabled={busy} onPress={back} />
    </Screen>
  );
}
