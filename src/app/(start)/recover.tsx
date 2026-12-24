import { usePreventRemove, useRouter } from 'expo-router';
import { useState } from 'react';
import { Platform, View } from 'react-native';

import { actions } from '@/data';
import { ERROR_TEXT, isTemporary, type ErrorCode } from '@/domain/errors';
import { EMAIL_CODE_LENGTH, RECOVERY_WAIT_DAYS } from '@/domain/limits';
import { countTyped } from '@/features/recovery/code';
import { Points, Problem } from '@/features/settings/parts';
import { useTask } from '@/features/settings/useTask';
import { setStartFlow } from '@/features/start/flow';
import { Banner, Button, CodeInput, Header, Screen, Text, TextField, useAnnounce } from '@/ui/components';
import { routes } from '@/ui/routes';
import { useBack } from '@/features/start/useBack';

/** Said only after the mailed code was right, so they may speak about the account. */
const REFUSALS: Partial<Record<ErrorCode, string>> = {
  suspended: 'This account is paused, so it can’t be moved. If you think that’s wrong, write to us under Help.',
  not_allowed: 'The account can’t be moved to this address. Try a different one.',
  reauth_required: 'That took a little too long. Please ask for a new code.',
  not_signed_in: 'That took a little too long. Please ask for a new code.',
};
const UNSURE = 'We can’t tell whether it worked';
type Fault = { field: 'code' | 'email' | 'none'; text: string };

/**
 * For somebody whose mailbox is gone. What is typed here stays in the memory of this page. Until the mailed code is entered every
 * step reads the same, whether the recovery code is right or not.
 */
export default function Recover() {
  const router = useRouter();
  const back = useBack();
  const [step, setStep] = useState<'ask' | 'enter' | 'unsure' | 'moved'>('ask');
  const [recoveryCode, setRecoveryCode] = useState('');
  const [email, setEmail] = useState('');
  const [mailed, setMailed] = useState('');
  const [codeSent, setCodeSent] = useState(true);
  const [fault, setFault] = useState<Fault>();
  /** Set when the account may have moved already: then the new address simply signs in. */
  const [trySignIn, setTrySignIn] = useState(false);
  const { run, busy, error, clear } = useTask();
  const address = email.trim();

  const reset = () => {
    clear();
    setFault(undefined);
    setTrySignIn(false);
  };
  /** What was typed stays, so that it can be compared and corrected. */
  const startAgain = (reason?: Fault) => {
    reset();
    setMailed('');
    setFault(reason);
    setStep('ask');
  };
  // One step back: from the header, Android's button and the iPhone's swipe. Nothing interrupts the move itself.
  const letGo = usePreventRemove(step === 'enter' || step === 'unsure', () => {
    if (!busy) startAgain();
  });

  const ask = () => {
    reset();
    void run(
      async () => {
        await actions.requestRecovery(recoveryCode, address);
        setMailed('');
        setStep('enter');
      },
      (code) => {
        if (code === 'invalid_input') setFault({ field: 'email', text: 'Please check the address. It should look like name@example.com.' });
        if (code === 'invalid_code') setFault({ field: 'code', text: 'That isn’t a complete recovery code. Please compare it with the one you kept.' });
        return code === 'invalid_input' || code === 'invalid_code';
      },
    );
  };
  const refused = (code: ErrorCode): boolean => {
    if (code === 'wrong_code') setMailed('');
    if (code === 'offline' || code === 'unknown') setTrySignIn(true);
    if (code === 'wrong_code' || isTemporary(code)) return false;
    if (code === 'invalid_code') {
      startAgain({ field: 'code', text: `That recovery code doesn’t work. Maybe it was used already, you made a newer one, or it’s less than ${RECOVERY_WAIT_DAYS} days old.` });
    } else if (code === 'profile_exists') {
      startAgain();
      setTrySignIn(true);
    } else startAgain({ field: 'none', text: REFUSALS[code] ?? ERROR_TEXT[code] });
    return true;
  };
  const finish = () => {
    reset();
    void run(async () => {
      const result = await actions.finishRecovery({ recoveryCode, newEmail: address, mailedCode: mailed });
      setMailed('');
      // The recovery code stays: it may be needed again.
      if (result.moved === 'unknown') return setStep('unsure');
      setRecoveryCode('');
      setCodeSent(result.codeSent);
      setStep('moved');
    }, refused);
  };
  /** From here on it is an ordinary sign-in. */
  const signIn = (mailFirst: boolean) =>
    run(async () => {
      if (mailFirst) await actions.requestSignInCode(address);
      setStartFlow({ email: address, purpose: 'signIn' });
      setStep('ask');
      letGo();
      router.replace(routes.code);
    });

  useAnnounce(step === 'moved' ? 'Your account has moved' : undefined);
  useAnnounce(step === 'unsure' ? UNSURE : undefined);

  if (step === 'unsure') {
    return (
      <Screen
        header={<Header onBack={back} />}
        footer={<Button label="Sign in with this address" loading={busy} onPress={() => void signIn(true)} />}
      >
        <View accessibilityLiveRegion="polite"><Text variant="title">{UNSURE}</Text></View>
        <Text>The connection broke off before the answer came. Try to sign in with {address}: if your account is there now, we’ll email you a code.</Text>
        <Text tone="muted">If no email comes after a few minutes, start again. That’s safe, even if it did work.</Text>
        <Problem message={error} />
        <Button variant="quiet" label="Start again" disabled={busy} onPress={() => startAgain()} />
      </Screen>
    );
  }

  if (step === 'moved') {
    return (
      <Screen
        header={<Header onBack={back} />}
        footer={<Button label={codeSent ? 'Enter the second code' : 'Email me a code'} loading={busy} onPress={() => void signIn(!codeSent)} />}
      >
        <View accessibilityLiveRegion="polite"><Text variant="title">Your account has moved</Text></View>
        <Text>You now sign in with {address}. Your recovery code is used up and your other devices are signed out.</Text>
        <Text>
          {codeSent
            ? 'One last step: we’ve sent a second code to the same address.'
            : 'One last step: we need to send a second code to the same address.'}
        </Text>
        <Problem message={error} />
      </Screen>
    );
  }
  const alreadyThere = trySignIn ? (
    <>
      <Banner
        news
        message={step === 'ask'
          ? `${address} already has an account. If yours has moved there, just sign in with this address. If not, choose another one.`
          : `If this keeps happening, your account may have moved already. Then you can simply sign in with ${address}.`}
      />
      <Button variant="secondary" label="Sign in with this address" disabled={busy} onPress={() => void signIn(true)} />
    </>
  ) : null;
  if (step === 'enter') {
    const wrong = error === ERROR_TEXT.wrong_code;
    return (
      <Screen
        header={<Header onBack={back} />}
        footer={<Button label="Get back in" loading={busy} disabled={mailed.length !== EMAIL_CODE_LENGTH} onPress={finish} />}
      >
        <Text variant="title">Check your new mailbox</Text>
        <Text tone="muted">If the recovery code is right, an {EMAIL_CODE_LENGTH}-digit code is on its way to {address}.</Text>
        <CodeInput
          autoFocus value={mailed} disabled={busy} error={wrong ? 'That code didn’t match or has expired. You can try again.' : undefined}
          onChange={(text) => {
            reset();
            setMailed(text);
          }}
        />
        <Problem message={wrong ? undefined : error} />
        {alreadyThere}
        <Text variant="caption" tone="muted">Nothing arrived? Check the recovery code and the address, then start again.</Text>
        <Button variant="quiet" label="Start again" disabled={busy} onPress={() => startAgain()} />
      </Screen>
    );
  }
  return (
    <Screen
      header={<Header onBack={back} />}
      footer={<Button label="Email me a code" loading={busy} disabled={address === '' || recoveryCode.trim() === ''} onPress={ask} />}
    >
      <Text variant="title">Use your recovery code</Text>
      <Text tone="muted">We’ll send a code to the new address. Nothing changes until you enter it.</Text>
      <TextField
        label="Recovery code" value={recoveryCode} error={fault?.field === 'code' ? fault.text : undefined}
        helper={recoveryCode === '' ? 'Small letters, spaces and dashes are fine.' : countTyped(recoveryCode)}
        // Keyboards remember words. On Android only this type of field stops them.
        keyboardType={Platform.OS === 'android' ? 'visible-password' : 'default'} autoCapitalize="characters" autoCorrect={false}
        spellCheck={false} autoComplete="off" textContentType="none" importantForAutofill="no"
        onChangeText={(text) => {
          reset();
          setRecoveryCode(text);
        }}
      />
      <TextField
        label="New email" value={email} error={fault?.field === 'email' ? fault.text : undefined} autoCapitalize="none" autoCorrect={false}
        autoComplete="email" textContentType="emailAddress" keyboardType="email-address" inputMode="email"
        onChangeText={(text) => {
          reset();
          setEmail(text);
        }}
      />
      <Problem message={error ?? (fault?.field === 'none' ? fault.text : undefined)} />
      {alreadyThere}
      <Points
        items={[
          { icon: 'clock', text: `A new code starts to work ${RECOVERY_WAIT_DAYS} days after it was made.` },
          { icon: 'info', text: 'No recovery code? Without it we can’t open the account, because we can’t be sure it’s yours.' },
        ]}
      />
    </Screen>
  );
}
