import { useRouter } from 'expo-router';
import { useState } from 'react';

import { actions } from '@/data';
import { useTask } from '@/features/settings/useTask';
import { setStartFlow, useStartFlow } from '@/features/start/flow';
import { Button, Header, Screen, Text, TextField } from '@/ui/components';
import { routes } from '@/ui/routes';
import { useBack } from '@/features/start/useBack';

/** For a new account (after the age question) and for signing in. */
export default function Email() {
  const router = useRouter();
  const signUp = useStartFlow((s) => s.purpose) === 'signUp';
  const [email, setEmail] = useState('');
  const [invalid, setInvalid] = useState(false);
  const { run, busy, error, clear } = useTask();

  const send = () =>
    run(
      async () => {
        await (signUp ? actions.requestSignUpCode(email) : actions.requestSignInCode(email));
        setStartFlow({ email: email.trim() });
        router.push(routes.code);
      },
      (code) => {
        if (code === 'invalid_input') setInvalid(true);
        return code === 'invalid_input';
      },
    );

  return (
    <Screen
      header={<Header onBack={useBack()} />}
      footer={<Button label="Email me a code" loading={busy} disabled={email.trim() === ''} onPress={() => void send()} />}
    >
      <Text variant="title">{signUp ? 'What’s your email?' : 'Welcome back'}</Text>
      <Text tone="muted">
        {signUp
          ? 'We’ll send a short code to make sure it’s yours. There’s no password to remember.'
          : 'Enter the email address of your account and we’ll send you a short code.'}
      </Text>
      <TextField
        label="Email" value={email} error={invalid ? 'Please check the address. It should look like name@example.com.' : error}
        autoFocus autoCapitalize="none" autoCorrect={false} autoComplete="email" textContentType="emailAddress"
        keyboardType="email-address" inputMode="email" returnKeyType="go" onSubmitEditing={() => void send()}
        onChangeText={(text) => {
          setInvalid(false);
          clear();
          setEmail(text);
        }}
      />
      {signUp ? (
        <Text variant="caption" tone="muted">It’s only for signing in and messages about your account. Other people never see it.</Text>
      ) : (
        <>
          <Button variant="quiet" label="Create an account instead" onPress={() => router.replace(routes.age)} />
          <Button variant="quiet" label="I can’t reach my old email" onPress={() => router.push(routes.recover)} />
        </>
      )}
    </Screen>
  );
}
