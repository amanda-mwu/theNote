import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, useWindowDimensions, View } from 'react-native';

import { EnvelopeArt } from '@/art';
import { actions, usePreferences, useSyncStatus, type SendResult } from '@/data';
import { STAMPS } from '@/domain/catalog';
import { ERROR_TEXT } from '@/domain/errors';
import type { LetterStyle } from '@/domain/types';
import { Button, EnvelopeSealing, Screen, StampUnlock, Text } from '@/ui/components';
import { useTheme } from '@/ui/theme';
import { useHaptic } from '@/ui/useRun';

export interface SendingProps {
  style: LetterStyle;
  name: string;
  /** Undefined until the server answered or the letter was put aside. */
  result: SendResult | undefined;
  onDone: () => void;
  onAnother: () => void;
  /** Take a refused letter back to change it. */
  onChange: () => void;
  onSeeWaiting: () => void;
  changing: boolean;
}

/** The envelope is sealed while the letter travels. Success is only claimed when the server has it. */
export function Sending({ style, name, result, onDone, onAnother, onChange, onSeeWaiting, changing }: SendingProps) {
  const [sealed, setSealed] = useState(false);
  // The second half of a double tap on "Send" must not skip the animation it just started.
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(true), 600);
    return () => clearTimeout(timer);
  }, []);
  const { colors } = useTheme();
  const { height } = useWindowDimensions();
  const haptic = useHaptic();
  const width = Math.min(280, height * 0.45);

  if (!sealed) {
    return (
      <Screen centered>
        <View style={{ pointerEvents: settled ? 'auto' : 'none' }}>
          <EnvelopeSealing {...style} name={name} width={width} onHaptic={haptic} onDone={() => setSealed(true)} />
        </View>
      </Screen>
    );
  }
  const envelope = <EnvelopeArt width={width} stationery={style.stationery} envelope={style.envelope} side="front" stamp={style.stamp} name={name} />;
  if (!result) {
    return (
      <Screen centered>
        <View style={styles.page}>
          {envelope}
          <View accessible accessibilityRole="progressbar" accessibilityLiveRegion="polite" style={styles.busy}>
            <ActivityIndicator color={colors.primary} />
            <Text tone="muted">Almost there…</Text>
          </View>
        </View>
      </Screen>
    );
  }
  if (result.status === 'sent') {
    return (
      <Screen
        centered
        footer={<><Button label="Done" onPress={onDone} /><Button variant="quiet" label="Write another" onPress={onAnother} /></>}
      >
        <View style={styles.page}>
          {envelope}
          <Words title={`Tucked away for ${name}.`} text="They can open it in their own time." />
          {result.newStamp ? <NewStamp id={result.newStamp} /> : null}
        </View>
      </Screen>
    );
  }
  if (result.status === 'waiting') return <Waiting envelope={envelope} name={name} onDone={onDone} onSeeWaiting={onSeeWaiting} />;
  return (
    <Screen
      centered
      footer={<><Button label="Change it" loading={changing} onPress={onChange} /><Button variant="quiet" label="Leave it for now" disabled={changing} onPress={onDone} /></>}
    >
      <View style={styles.page}>
        {envelope}
        <Words title="This one hasn’t gone out." text={`${ERROR_TEXT[result.error]} Your words are safe on this device.`} />
      </View>
    </Screen>
  );
}

function Waiting({ envelope, name, onDone, onSeeWaiting }: { envelope: React.ReactNode; name: string; onDone: () => void; onSeeWaiting: () => void }) {
  const { online } = useSyncStatus();
  return (
    <Screen
      centered
      footer={<><Button label="Done" onPress={onDone} /><Button variant="quiet" label="See what’s waiting" onPress={onSeeWaiting} /></>}
    >
      <View style={styles.page}>
        {envelope}
        <Words
          title="Sealed, not sent yet."
          text={
            online
              ? `We couldn’t reach our server just now. Your letter for ${name} is saved on this device and goes out by itself.`
              : `You’re offline. Your letter for ${name} is saved on this device and goes out by itself when you’re connected.`
          }
        />
      </View>
    </Screen>
  );
}

const Words = ({ title, text }: { title: string; text: string }) => (
  <View accessibilityLiveRegion="polite" style={styles.words}>
    <Text variant="title" align="center">{title}</Text>
    <Text tone="muted" align="center">{text}</Text>
  </View>
);

function NewStamp({ id }: { id: (typeof STAMPS)[number]['id'] }) {
  const celebrate = usePreferences()?.celebrations ?? true;
  const haptic = useHaptic();
  const name = STAMPS.find((s) => s.id === id)?.name ?? '';
  useEffect(() => {
    actions.dismissNewStamp().catch(() => undefined); // shown here, so not again on Home
  }, []);
  return (
    <View style={styles.words}>
      <StampUnlock stamp={id} label={`New stamp: ${name}`} size={104} celebrate={celebrate} onHaptic={celebrate ? haptic : undefined} />
      <Text variant="subheading" align="center">A little something for your collection.</Text>
      <Text tone="muted" align="center">{name}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { alignItems: 'center', gap: 22 },
  busy: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  words: { alignItems: 'center', gap: 6, maxWidth: 420 },
});
