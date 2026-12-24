import { useState } from 'react';
import { StyleSheet } from 'react-native';

import { config, type Enrollment } from '@/data';
import { PAIRING_CODE_LENGTH } from '@/domain/limits';
import { Button, Card, CodeInput, Text, useAnnounce } from '@/ui/components';

import { Points, Problem, Rows, SiteRow } from '../settings/parts';

/** The server stops accepting a code after this many wrong tries. */
export const MAX_TRIES = 5;

export interface GuardianCodeProps {
  guardian: Enrollment;
  /** Wrong tries since this guardian was chosen. */
  wrong: number;
  busy: boolean;
  /** Any other problem. */
  error?: string | undefined;
  confirmLabel: string;
  onSubmit: (code: string) => void;
  /** Leave without accepting anybody. */
  onStop: () => void;
}

/**
 * For the child: the code their parent tells them in person. A name can be copied by a stranger, the
 * code cannot, so the way out is always in sight.
 */
export function GuardianCode({ guardian, wrong, busy, error, confirmLabel, onSubmit, onStop }: GuardianCodeProps) {
  const [code, setCode] = useState('');
  const [answered, setAnswered] = useState(0); // the wrong tries already seen, so typing again clears the message
  const [stranger, setStranger] = useState(false);

  const stopped = `Good that you stopped. We haven’t connected you with anyone. Show this to a parent, or another grown-up you trust. They can also write to us${
    config.supportEmail ? ` at ${config.supportEmail}` : ''
  }.`;
  useAnnounce(stranger ? stopped : undefined);

  if (stranger) {
    return (
      <>
        <Card style={styles.card}>
          <Text variant="subheading" accessibilityRole="header">Ask your parent or guardian</Text>
          <Text accessibilityLiveRegion="polite">{stopped}</Text>
        </Card>
        <Points
          items={[
            { icon: 'family', text: 'Your parent can set up The Note with you in their own account, under “Family”.' },
            { icon: 'shield', text: 'Never use a code from someone you don’t know in real life.' },
          ]}
        />
        <Rows><SiteRow page="support" title="Help and contact" icon="help" /></Rows>
        <Button label="Sign out" loading={busy} onPress={onStop} />
        <Button variant="quiet" label="Go back" disabled={busy} onPress={() => setStranger(false)} />
      </>
    );
  }

  const usedUp = wrong >= MAX_TRIES;
  const problem = usedUp
    ? 'That was too many tries. Ask your parent to make a new code, then type it here.'
    : wrong > answered
      ? 'That isn’t the right code. Check it with your parent and try again. Still not working? Ask them to make a new one.'
      : undefined;
  return (
    <>
      <Text>
        {`Ask ${guardian.guardian_name} for the ${PAIRING_CODE_LENGTH}-digit code. They can see it in their app and tell you in person.`}
      </Text>
      <CodeInput
        label="Code from your parent" emailed={false} length={PAIRING_CODE_LENGTH} value={code} error={problem} disabled={busy}
        onChange={(next) => {
          setAnswered(wrong);
          setCode(next);
        }}
      />
      <Problem message={error} />
      <Button label={confirmLabel} loading={busy} disabled={code.length < PAIRING_CODE_LENGTH} onPress={() => onSubmit(code)} />
      <Card variant="sunken">
        <Text>
          Only use a code that your parent or guardian told you themselves. Did it come in a message, or from someone else? Then stop here.
        </Text>
      </Card>
      <Button variant="secondary" label="I don’t know this person" disabled={busy} onPress={() => setStranger(true)} />
    </>
  );
}

const styles = StyleSheet.create({ card: { gap: 6 } });
