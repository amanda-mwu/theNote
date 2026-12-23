import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { actions, config, RESEND_SECONDS, useSession } from '@/data';
import { ERROR_TEXT } from '@/domain/errors';
import { Button, CodeInput, Text, TextField } from '@/ui/components';

import { Problem } from './parts';
import { useTask } from './useTask';

const CODE_LENGTH = 6;

export interface FreshCodeProps {
  /** Names what happens after the code: "Delete my account". */
  confirmLabel: string;
  tone?: 'default' | 'danger';
  /**
   * Runs once the code was accepted. When it fails the person can try again without a new code,
   * unless the server asks for one.
   */
  onConfirmed: () => Promise<void>;
}

/**
 * Confirms with a new code from the person's own email, for actions that answer `reauth_required`.
 * Also works while the account is suspended. Nothing happens until the button is pressed.
 */
export function FreshCode({ confirmLabel, tone = 'default', onConfirmed }: FreshCodeProps) {
  const { email } = useSession();
  const [step, setStep] = useState<'ask' | 'enter' | 'accepted'>('ask');
  const [code, setCode] = useState('');
  const [wait, setWait] = useState(0);
  const { run, busy, error, clear } = useTask();

  const waiting = wait > 0;
  useEffect(() => {
    if (!waiting) return;
    const timer = setInterval(() => setWait((left) => Math.max(0, left - 1)), 1000);
    return () => clearInterval(timer);
  }, [waiting]);

  const send = () =>
    run(async () => {
      await actions.requestConfirmationCode();
      setCode('');
      setStep('enter');
      setWait(RESEND_SECONDS);
    });

  const confirm = () =>
    run(
      async () => {
        if (step === 'enter') {
          await actions.submitCode(email ?? '', code);
          setStep('accepted');
        }
        await onConfirmed();
      },
      (problem) => {
        if (problem === 'wrong_code') setCode('');
        if (problem === 'reauth_required') {
          setCode('');
          setStep('ask');
        }
      },
    );

  if (step === 'ask') {
    return (
      <View style={styles.wrap}>
        <Text tone="muted">
          To be sure it’s you, we’ll email a 6-digit code{email ? ` to ${email}` : ''}.
        </Text>
        <Problem message={error} />
        <Button label="Email me a code" icon="envelope" loading={busy} onPress={send} />
      </View>
    );
  }

  const wrongCode = error === ERROR_TEXT.wrong_code;
  // Store reviewers cannot read our mail; the data layer takes this account's password as its code.
  const reviewer = config.reviewEmail !== '' && email?.trim().toLowerCase() === config.reviewEmail.trim().toLowerCase();
  const change = (next: string) => {
    clear();
    setCode(next);
  };
  return (
    <View style={styles.wrap}>
      {step === 'enter' ? (
        <>
          <Text tone="muted">We sent a code to {email}. It works for 10 minutes.</Text>
          {reviewer ? (
            <TextField
              label="Review password" value={code} onChangeText={change} error={wrongCode ? error : undefined}
              secureTextEntry autoFocus autoCapitalize="none" autoCorrect={false}
            />
          ) : (
            <CodeInput autoFocus value={code} onChange={change} error={wrongCode ? error : undefined} disabled={busy} />
          )}
        </>
      ) : (
        <Text tone="muted">Your code was accepted.</Text>
      )}
      <Problem message={wrongCode ? undefined : error} />
      <Button
        label={step === 'accepted' && error ? 'Try again' : confirmLabel}
        variant={tone === 'danger' ? 'danger' : 'primary'}
        loading={busy}
        disabled={step === 'enter' && code.length < CODE_LENGTH}
        onPress={confirm}
      />
      {step === 'enter' ? (
        <Button
          variant="quiet"
          label={waiting ? `Send a new code in ${wait} s` : 'Send a new code'}
          accessibilityLabel="Send a new code"
          accessibilityHint={waiting ? 'Available in less than a minute' : undefined}
          disabled={waiting || busy}
          onPress={send}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({ wrap: { gap: 14 } });
