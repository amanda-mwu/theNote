import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { actions } from '@/data';
import { ERROR_TEXT } from '@/domain/errors';
import { LIMITS } from '@/domain/limits';
import { checkText, cleanText } from '@/domain/text';
import { Problem } from '@/features/settings/parts';
import { useTask } from '@/features/settings/useTask';
import { Banner, Button, TextArea } from '@/ui/components';

export interface AppealProps {
  helper: string;
  /** Shown when this kind of pause cannot be appealed. */
  notAllowed?: string;
}

/** A message to the people who decide about a paused account. */
export function Appeal({ helper, notAllowed }: AppealProps) {
  const [text, setText] = useState('');
  const [state, setState] = useState<'writing' | 'sent' | 'refused'>('writing');
  const { run, busy, error, clear } = useTask();
  if (state === 'sent') {
    return <Banner tone="success" title="Thank you" message="A person will read this and look at your account again." />;
  }
  if (state === 'refused') return <Banner news message={notAllowed ?? ''} />;
  const problem = checkText(text, LIMITS.reportDetails);
  const send = () =>
    run(
      async () => {
        await actions.submitAppeal(cleanText(text));
        setState('sent');
      },
      (code) => {
        if (code !== 'not_allowed' || !notAllowed) return false;
        setState('refused');
        return true;
      },
    );
  return (
    <View style={styles.wrap}>
      <TextArea
        label="Your message" helper={helper} value={text} limit={LIMITS.reportDetails}
        error={problem === 'text_only' ? ERROR_TEXT.text_only : undefined}
        onChangeText={(next) => {
          clear();
          setText(next);
        }}
      />
      <Problem message={error} />
      <Button
        variant="secondary" label="Send" loading={busy} disabled={problem !== null}
        onPress={() => void send()}
      />
    </View>
  );
}

const styles = StyleSheet.create({ wrap: { gap: 14 } });
