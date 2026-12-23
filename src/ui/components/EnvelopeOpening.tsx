import { useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { Easing, useAnimatedReaction, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import type { EnvelopeId, SealId, StationeryId } from '../../domain/catalog';
import {
  ENVELOPE_RATIO, EnvelopeBack, EnvelopeFlapClosed, EnvelopeFlapOpen, EnvelopeFront, FLAP_RATIO, SEAL_SCALE, SEAL_Y, SealArt, StationerySwatch,
} from '../../art';
import { useTheme } from '../theme';
import { mix, phase, type OnHaptic } from './motion';
import { Tap } from './Tap';
import { Text } from './Text';

export interface EnvelopeOpeningProps {
  stationery: StationeryId;
  envelope: EnvelopeId;
  seal: SealId;
  /** The letter. Mounted on the first tap and shown when the envelope is open. */
  children: ReactNode;
  /** Spoken name while closed, for example "Note from Grandma. Sealed." */
  label: string;
  hint?: string;
  /** Skip the envelope: for letters opened before. */
  initiallyOpen?: boolean;
  /** Words under the closed envelope; tapping them opens it too. */
  prompt?: string | undefined;
  /** Called on the first tap, before the animation: mark the letter as opened here. */
  onOpen?: (() => void) | undefined;
  /** Called when the letter is fully visible. */
  onOpened?: (() => void) | undefined;
  onHaptic?: OnHaptic;
  /** Width of the envelope. Default 300. */
  width?: number;
}

const TOTAL = 1700;

/**
 * Tap: the seal lifts, the flap opens, the letter rises, then gives way to `children`.
 * A second tap finishes at once. With reduced motion the letter simply fades in.
 */
export function EnvelopeOpening({
  stationery, envelope, seal, children, label, hint = 'Opens the letter', initiallyOpen = false, prompt, onOpen, onOpened, onHaptic, width = 300,
}: EnvelopeOpeningProps) {
  const { reducedMotion, motion } = useTheme();
  const [stage, setStage] = useState<'closed' | 'opening' | 'open'>(initiallyOpen ? 'open' : 'closed');
  const p = useSharedValue(initiallyOpen ? 1 : 0);
  const h = width / ENVELOPE_RATIO;
  const flapH = h * FLAP_RATIO;
  const sealSize = width * SEAL_SCALE;
  const part = { width, stationery, envelope };

  const finish = () => { setStage('open'); onOpened?.(); };
  const cue = () => onHaptic?.('soft');
  const press = () => {
    if (stage === 'opening') { // second tap: skip to the end
      p.value = withTiming(1, { duration: motion.quick }, (done) => { if (done) scheduleOnRN(finish); });
      return;
    }
    if (stage !== 'closed') return;
    onHaptic?.('tap');
    onOpen?.();
    setStage('opening');
    if (reducedMotion) p.value = 0.78;
    p.value = withTiming(1, { duration: reducedMotion ? motion.quick : TOTAL, easing: Easing.linear }, (done) => { if (done) scheduleOnRN(finish); });
  };
  useAnimatedReaction(() => p.value > 0.42, (now, before) => {
    if (now && before === false && !reducedMotion) scheduleOnRN(cue);
  });

  const sealStyle = useAnimatedStyle(() => {
    const k = phase(p.value, 0, 0.16);
    return { opacity: 1 - k, transform: [{ translateY: -k * 16 }, { scale: 1 + k * 0.22 }, { rotate: `${k * 14}deg` }] };
  });
  const closedFlap = useAnimatedStyle(() => ({ transform: [{ scaleY: Math.max(0.001, 1 - phase(p.value, 0.12, 0.28)) }], opacity: p.value > 0.28 ? 0 : 1 }));
  const openFlap = useAnimatedStyle(() => ({ transform: [{ scaleY: Math.max(0.001, phase(p.value, 0.26, 0.44)) }], opacity: p.value < 0.26 ? 0 : 1 }));
  const letter = useAnimatedStyle(() => {
    const k = phase(p.value, 0.42, 0.74);
    return { transform: [{ translateY: mix(0, -h * 0.72, k) }] };
  });
  const scene = useAnimatedStyle(() => {
    const k = phase(p.value, 0.84, 0.94);
    return { opacity: 1 - k, transform: [{ translateY: reducedMotion ? 0 : k * 48 }] };
  });
  const content = useAnimatedStyle(() => {
    const k = phase(p.value, 0.78, 1);
    return { opacity: reducedMotion ? k : phase(p.value, 0.78, 0.88), transform: [{ translateY: reducedMotion ? 0 : (1 - k) * 28 }] };
  });

  if (stage === 'open') return <Animated.View style={[styles.full, content]}>{children}</Animated.View>;
  return (
    <View style={styles.wrap}>
      <Animated.View style={scene}>
        <Tap onPress={press} accessibilityLabel={label} accessibilityHint={hint} accessibilityState={{ busy: stage === 'opening' }} style={styles.tap}>
          <View style={{ width, height: flapH + h }}>
            <Animated.View style={[styles.layer, styles.fromBottom, openFlap]}><EnvelopeFlapOpen {...part} /></Animated.View>
            <View style={[styles.layer, { top: flapH }]}>
              <EnvelopeBack {...part} />
              <Animated.View style={[styles.layer, { left: width * 0.06, top: h * 0.07 }, letter]}>
                <StationerySwatch id={stationery} width={width * 0.88} height={h * 0.88} />
              </Animated.View>
              <View style={styles.layer}><EnvelopeFront {...part} /></View>
              <Animated.View style={[styles.layer, styles.fromTop, closedFlap]}><EnvelopeFlapClosed {...part} /></Animated.View>
              <Animated.View style={[styles.layer, { left: (width - sealSize) / 2, top: h * SEAL_Y - sealSize / 2 }, sealStyle]}><SealArt id={seal} size={sealSize} /></Animated.View>
            </View>
          </View>
          {prompt && stage === 'closed' ? <Text tone="muted" align="center" style={styles.prompt}>{prompt}</Text> : null}
        </Tap>
      </Animated.View>
      {stage === 'opening' ? <Animated.View style={[styles.over, content]}>{children}</Animated.View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { width: '100%', alignItems: 'center' },
  tap: { alignItems: 'center', borderRadius: 12 },
  prompt: { paddingVertical: 20 },
  full: { width: '100%' },
  layer: { position: 'absolute', top: 0, left: 0 },
  over: { position: 'absolute', top: 0, left: 0, right: 0, pointerEvents: 'none' },
  fromTop: { transformOrigin: 'top' },
  fromBottom: { transformOrigin: 'bottom' },
});
