import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { actions } from '@/data';
import { Button, Card, Text, useAnnounceChange } from '@/ui/components';
import { useTheme } from '@/ui/theme';

import { Problem } from '../settings/parts';
import { useTask } from '../settings/useTask';

export interface PairingCodeProps {
  enrollmentId: string;
  childName: string;
  /** Null when it is used up: too many wrong tries, or none was made yet. */
  code: string | null;
}

/** For the guardian: the digits the child types to show that this really is their parent. */
export function PairingCode({ enrollmentId, childName, code: given }: PairingCodeProps) {
  const { colors, radii } = useTheme();
  const { run, busy, error } = useTask();
  // A new code is shown at once. It gives way as soon as the account brings another one.
  const [made, setMade] = useState<{ code: string; instead: string | null }>();
  const code = made && made.instead === given ? made.code : given;
  const spoken = code ? `Code: ${code.split('').join(', ')}` : undefined;
  useAnnounceChange(spoken);
  const renew = () =>
    run(async () => {
      const { pairing_code: next } = await actions.childNewPairingCode(enrollmentId);
      setMade({ code: next, instead: given });
    });
  return (
    <Card variant="raised" style={styles.card}>
      <Text variant="heading" align="center">{`The code for ${childName}`}</Text>
      {code ? (
        <>
          <View
            accessible accessibilityRole="text" accessibilityLabel={spoken} accessibilityLiveRegion="polite"
            style={[styles.digits, { backgroundColor: colors.surfaceSunken, borderRadius: radii.md }]}
          >
            {/* Two groups that may wrap between, never inside. */}
            <Text variant="display" align="center">{code.slice(0, 3)}</Text>
            <Text variant="display" align="center">{code.slice(3)}</Text>
          </View>
          <Text align="center">Tell it to your child yourself. Don’t send it to anyone else.</Text>
          <Text variant="caption" tone="muted" align="center">
            {`${childName} types it on their own phone. That’s how they know it’s really you.`}
          </Text>
        </>
      ) : (
        <Text align="center">{`The last code doesn’t work anymore. Make a new one and tell ${childName}.`}</Text>
      )}
      <Problem message={error} />
      <Button label="Make a new code" icon="refresh" variant={code ? 'quiet' : 'secondary'} loading={busy} onPress={renew} />
      {code ? <Text variant="caption" tone="muted" align="center">A new code replaces this one.</Text> : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: 12 },
  digits: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', columnGap: 18, paddingHorizontal: 12, paddingVertical: 14 },
});
