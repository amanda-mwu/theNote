import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { actions, config, useSession } from '@/data';
import { ERROR_TEXT } from '@/domain/errors';
import { EMAIL_CODE_LENGTH } from '@/domain/limits';
import { sameEmail } from '@/domain/text';
import { Button, CodeInput, Text, TextField } from '@/ui/components';

import { Problem } from './parts';
import { ResendButton, useResendWait } from './ResendButton';
import { useTask } from './useTask';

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
  const [wait, startWait] = useResendWait();
  const { run, busy, error, clear } = useTask();

  const send = () =>
    run(async () => {
      await actions.requestConfirmationCode();
      setCode('');
      setStep('enter');
      startWait();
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
          To be sure it’s you, we’ll email an {EMAIL_CODE_LENGTH}-digit code{email ? ` to ${email}` : ''}.
        </Text>
        <Problem message={error} />
        <Button label="Email me a code" icon="envelope" loading={busy} onPress={send} />
      </View>
    );
  }

  const wrongCode = error === ERROR_TEXT.wrong_code;
  // Store reviewers cannot read our mail; the data layer takes this account's password as its code.
  const reviewer = config.reviewEmail !== '' && email !== null && sameEmail(email, config.reviewEmail);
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
        disabled={step === 'enter' && (reviewer ? code === '' : code.length < EMAIL_CODE_LENGTH)}
        onPress={confirm}
      />
      {step === 'enter' ? <ResendButton label="Send a new code" wait={wait} disabled={busy} onPress={send} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({ wrap: { gap: 14 } });
