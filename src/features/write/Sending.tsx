import { useEffect, useLayoutEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { ActivityIndicator, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';

import { ENVELOPE_RATIO, FLAP_RATIO, STAMP_RATIO } from '@/art';
import { actions, usePreferences, useSyncStatus, type SendResult } from '@/data';
import { STAMPS, type StampId } from '@/domain/catalog';
import { ERROR_TEXT } from '@/domain/errors';
import type { LetterStyle } from '@/domain/types';
import { Button, EnvelopeSealing, Screen, StampUnlock, Text, useAnnounce } from '@/ui/components';
import { useTheme } from '@/ui/theme';
import { useHaptic } from '@/ui/useRun';

/** The part of each result that this page needs. */
type Shown<S extends SendResult['status'], K extends keyof Extract<SendResult, { status: S }>> = Pick<Extract<SendResult, { status: S }>, 'status' | K>;

/** The words come in once the envelope is nearly in its place, a new stamp once they can be read. */
const WORDS_AFTER = 280;
const STAMP_AFTER = WORDS_AFTER + 480;
const BUSY = 'Almost there…';

export interface SendingProps {
  /** Answers have no stamp. */
  style: Omit<LetterStyle, 'stamp'> & { stamp?: StampId };
  name: string;
  /** Default `letter`. */
  what?: 'letter' | 'answer';
  /** Undefined until the server answered or the letter was put aside. */
  result: Shown<'sent', 'newStamp'> | Shown<'waiting', 'status'> | Shown<'attention', 'error'> | undefined;
  onDone: () => void;
  /** Offers to write another one. */
  onAnother?: () => void;
  /** Take a refused letter back to change it. */
  onChange?: () => void;
  onSeeWaiting: () => void;
  changing?: boolean;
}

/**
 * The envelope is sealed while the letter travels. Success is only claimed when the server has it.
 * It is one envelope all the way: once sealed it glides to its place and the words come in below.
 */
export function Sending({ style, name, what = 'letter', result, onDone, onAnother, onChange, onSeeWaiting, changing = false }: SendingProps) {
  const [sealed, setSealed] = useState(false);
  // The second half of a double tap on "Send" must not skip the animation it just started.
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(true), 600);
    return () => clearTimeout(timer);
  }, []);
  const { colors } = useTheme();
  const { online } = useSyncStatus();
  const { height } = useWindowDimensions();
  const haptic = useHaptic();
  const width = Math.min(280, height * 0.45);

  const sent = result?.status === 'sent';
  const refused = result?.status === 'attention';
  const arrived = sealed && sent;
  useEffect(() => {
    if (arrived) haptic('success');
  }, [arrived, haptic]);
  let words: { title: string; text: string } | null = null;
  if (sent) {
    words = {
      title: `Tucked away for ${name}.`,
      text: what === 'answer'
        ? 'They can read it in their own time.'
        : 'It’s resting in their mailbox. Their phone won’t buzz, so they’ll find it whenever they next look in.',
    };
  } else if (result?.status === 'waiting') {
    const saved = `Your ${what} for ${name} is saved on this device and goes out by itself`;
    words = {
      title: 'Sealed, not sent yet.',
      text: online ? `We couldn’t reach our server just now. ${saved}.` : `You’re offline. ${saved} when you’re connected.`,
    };
  } else if (refused) {
    words = { title: 'This one hasn’t gone out.', text: `${ERROR_TEXT[result.error]} Your words are safe on this device.` };
  }

  const buttons = refused ? (
    <>
      {onChange ? <Button label="Change it" loading={changing} onPress={onChange} /> : null}
      <Button variant="quiet" label="Leave it for now" disabled={changing} onPress={onDone} />
    </>
  ) : (
    <>
      <Button label="Done" onPress={onDone} />
      {!sent ? <Button variant="quiet" label="See what’s waiting" onPress={onSeeWaiting} />
        : onAnother ? <Button variant="quiet" label="Write another" onPress={onAnother} /> : null}
    </>
  );
  const shown = sealed && words !== null;
  useAnnounce(sealed && !words ? BUSY : undefined);
  useAnnounce(shown && words ? `${words.title} ${words.text}` : undefined);
  // The open flap needs room above the envelope only while it is being sealed.
  const above = (width / ENVELOPE_RATIO) * FLAP_RATIO;
  return (
    <Screen centered footer={shown ? <Rise>{buttons}</Rise> : undefined}>
      <View style={styles.page}>
        <Glide moment={!sealed ? 'sealing' : result?.status ?? 'busy'} style={{ marginTop: sealed ? -above : 0, pointerEvents: settled ? 'auto' : 'none' }}>
          <EnvelopeSealing {...style} name={name} width={width} onHaptic={haptic} onDone={() => setSealed(true)} />
        </Glide>
        {sealed && !words ? (
          <View accessible accessibilityRole="progressbar" accessibilityLiveRegion="polite" style={styles.busy}>
            <ActivityIndicator color={colors.primary} />
            <Text tone="muted">{BUSY}</Text>
          </View>
        ) : null}
        {shown ? (
          <Rise key="words">
            <View accessibilityLiveRegion="polite" style={styles.words}>
              <Text variant="title" align="center">{words?.title}</Text>
              <Text tone="muted" align="center">{words?.text}</Text>
            </View>
          </Rise>
        ) : null}
        {shown && result?.status === 'sent' && result.newStamp ? <NewStamp id={result.newStamp} /> : null}
      </View>
    </Screen>
  );
}

/**
 * Whenever `moment` changes the page around it: moves from where it was to where it is now, instead of jumping.
 * `held` puts it back in the same step in which the page changes, so the new place never flashes up; then `moved` animates.
 */
function Glide({ moment, style, children }: { moment: string; style: object; children: ReactNode }) {
  const { motion, reducedMotion } = useTheme();
  const place = useRef<ComponentRef<typeof View>>(null);
  const before = useRef<number | undefined>(undefined);
  const [held, setHeld] = useState(0);
  const moved = useSharedValue(0);
  useLayoutEffect(() => {
    place.current?.measureInWindow((_x, y) => {
      const from = before.current;
      before.current = y;
      if (from !== undefined && !reducedMotion) setHeld((h) => h + from - y);
    });
  }, [moment, reducedMotion]);
  useEffect(() => {
    moved.value = withTiming(-held, { duration: motion.gentle });
  }, [held, moved, motion]);
  const moving = useAnimatedStyle(() => ({ transform: [{ translateY: moved.value }] }));
  return (
    <View ref={place} collapsable={false} style={style}>
      <View style={{ transform: [{ translateY: held }] }}><Animated.View style={moving}>{children}</Animated.View></View>
    </View>
  );
}

/** Comes in softly once the envelope is nearly there. */
function Rise({ children }: { children: ReactNode }) {
  const { motion, reducedMotion } = useTheme();
  const p = useSharedValue(0);
  useEffect(() => {
    p.value = reducedMotion ? withTiming(1, { duration: motion.quick }) : withDelay(WORDS_AFTER, withTiming(1, { duration: motion.base }));
  }, [p, motion, reducedMotion]);
  const style = useAnimatedStyle(() => ({ opacity: p.value, transform: [{ translateY: reducedMotion ? 0 : 8 * (1 - p.value) }] }));
  return <Animated.View style={[styles.rise, style]}>{children}</Animated.View>;
}

const STAMP_SIZE = 104;

function NewStamp({ id }: { id: StampId }) {
  const celebrate = usePreferences()?.celebrations ?? true;
  const { reducedMotion } = useTheme();
  const haptic = useHaptic();
  const name = STAMPS.find((s) => s.id === id)?.name ?? '';
  const [landed, setLanded] = useState(reducedMotion);
  useEffect(() => {
    actions.dismissNewStamp().catch(() => undefined); // shown here, so not again on Home
    const timer = setTimeout(() => setLanded(true), STAMP_AFTER);
    return () => clearTimeout(timer);
  }, []);
  return (
    <View style={styles.words}>
      {/* Its room is there from the start, so nothing moves when it lands. */}
      <View style={styles.stamp}>
        {landed ? <StampUnlock stamp={id} label={`New stamp: ${name}`} size={STAMP_SIZE} celebrate={celebrate} onHaptic={celebrate ? haptic : undefined} /> : null}
      </View>
      <Rise>
        <View style={styles.words}>
          <Text variant="subheading" align="center">A little something for your collection.</Text>
          <Text tone="muted" align="center">{name}</Text>
        </View>
      </Rise>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { alignItems: 'center', gap: 22 },
  busy: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  words: { alignItems: 'center', gap: 6, maxWidth: 420 },
  rise: { gap: 6 },
  stamp: { minHeight: (STAMP_SIZE / STAMP_RATIO) * 1.35, justifyContent: 'center' },
});
