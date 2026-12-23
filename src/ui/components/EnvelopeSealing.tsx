import { useEffect, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { cancelAnimation, Easing, useAnimatedReaction, useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import type { EnvelopeId, SealId, StampId, StationeryId } from '../../domain/catalog';
import {
  ENVELOPE_RATIO, EnvelopeBack, EnvelopeFace, EnvelopeFlapClosed, EnvelopeFlapOpen, EnvelopeFront,
  FLAP_RATIO, SEAL_SCALE, SEAL_Y, SealArt, StampArt, StationeryEdge,
} from '../../art';
import { useTheme } from '../theme';
import { land, mix, phase, type OnHaptic } from './motion';
import { Tap } from './Tap';

export interface EnvelopeSealingProps {
  stationery: StationeryId;
  envelope: EnvelopeId;
  stamp: StampId;
  seal: SealId;
  /** Written on the front once the envelope has turned over. */
  name?: string | undefined;
  /** Called exactly once, when the animation has ended or was skipped. */
  onDone: () => void;
  onHaptic?: OnHaptic;
  /** Default 280. The scene is 1.62 times as tall as the envelope. */
  width?: number;
  /** Spoken while it plays. */
  label?: string;
}

const TOTAL = 3000;

/** Starts on mount. The sheet folds in three, slides in, the flap closes, wax, turn, stamp. A tap skips to the end. */
export function EnvelopeSealing({
  stationery, envelope, stamp, seal, name, onDone, onHaptic, width = 280, label = 'Sealing your letter',
}: EnvelopeSealingProps) {
  const t = useTheme();
  const { reducedMotion } = t;
  const s = t.stationery(stationery);
  const h = width / ENVELOPE_RATIO;
  const flapH = h * FLAP_RATIO;
  const sheetW = width * 0.86;
  const third = h * 0.5;
  const sealSize = width * SEAL_SCALE;
  const part = { width, stationery, envelope };
  const p = useSharedValue(reducedMotion ? 1 : 0);
  const fade = useSharedValue(reducedMotion ? 0 : 1);

  const callbacks = useRef({ onDone, onHaptic });
  useEffect(() => { callbacks.current = { onDone, onHaptic }; });
  const finished = useRef(false);
  const done = () => {
    if (finished.current) return;
    finished.current = true;
    callbacks.current.onDone();
  };
  const cue = (kind: 'soft' | 'seal' | 'success') => callbacks.current.onHaptic?.(kind);

  useEffect(() => {
    const end = (ok?: boolean) => { 'worklet'; if (ok) scheduleOnRN(done); };
    if (reducedMotion) {
      p.value = 1;
      fade.value = withTiming(1, { duration: 200 }, (ok) => {
        if (ok) fade.value = withDelay(700, withTiming(1, { duration: 1 }, end));
      });
    } else p.value = withTiming(1, { duration: TOTAL, easing: Easing.linear }, end);
    return () => { cancelAnimation(p); cancelAnimation(fade); };
    // Plays once per mount; changing the letter needs a new key.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useAnimatedReaction(() => (p.value > 0.93 ? 3 : p.value > 0.66 ? 2 : p.value > 0.44 ? 1 : 0), (now, before) => {
    if (before === null || reducedMotion || now <= before) return;
    scheduleOnRN(cue, now === 3 ? 'success' : now === 2 ? 'seal' : 'soft');
  });
  const skip = () => {
    if (finished.current) return;
    p.set(withTiming(1, { duration: 220 }, (ok) => { if (ok) scheduleOnRN(done); }));
  };

  const scene = useAnimatedStyle(() => ({ opacity: fade.value }));
  const foldUp = useAnimatedStyle(() => ({ transform: [{ scaleY: mix(1, -1, phase(p.value, 0.05, 0.17)) }] }));
  const foldDown = useAnimatedStyle(() => ({ transform: [{ scaleY: mix(1, -1, phase(p.value, 0.15, 0.27)) }] }));
  const backOfLower = useAnimatedStyle(() => ({ opacity: p.value > 0.11 ? 1 : 0 }));
  const backOfUpper = useAnimatedStyle(() => ({ opacity: p.value > 0.21 ? 1 : 0 }));
  const sheet = useAnimatedStyle(() => ({
    opacity: p.value > 0.62 ? 0 : 1,
    transform: [{ translateY: mix(0, h * 0.42, phase(p.value, 0.36, 0.5)) }],
  }));
  const envelopeIn = useAnimatedStyle(() => {
    const k = phase(p.value, 0.24, 0.36);
    const turn = phase(p.value, 0.76, 0.82);
    return { opacity: p.value >= 0.82 ? 0 : k, transform: [{ translateY: (1 - k) * h * 0.5 }, { scaleX: Math.max(0.001, 1 - turn) }] };
  });
  // The front half is a separate layer so the sheet can slide between the two.
  const openFlap = useAnimatedStyle(() => ({ transform: [{ scaleY: Math.max(0.001, 1 - phase(p.value, 0.5, 0.58)) }], opacity: p.value > 0.58 ? 0 : 1 }));
  const closedFlap = useAnimatedStyle(() => ({ transform: [{ scaleY: Math.max(0.001, phase(p.value, 0.57, 0.65)) }], opacity: p.value < 0.57 ? 0 : 1 }));
  const wax = useAnimatedStyle(() => {
    const k = land(p.value, 0.64, 0.72);
    return { opacity: phase(p.value, 0.64, 0.67), transform: [{ scale: mix(1.7, 1, k) }] };
  });
  const face = useAnimatedStyle(() => ({ opacity: p.value < 0.82 ? 0 : 1, transform: [{ scaleX: Math.max(0.001, phase(p.value, 0.82, 0.88)) }] }));
  const postage = useAnimatedStyle(() => {
    const k = land(p.value, 0.89, 0.96);
    return { opacity: phase(p.value, 0.89, 0.915), transform: [{ scale: mix(1.6, 1, k) }, { rotate: `${mix(-9, 3, k)}deg` }] };
  });

  const paper = { width: sheetW, height: third, backgroundColor: s.paper };
  const reverse = [styles.layer, paper, { borderWidth: 1, borderColor: s.paperEdge }];
  return (
    <Tap onPress={skip} accessibilityRole="image" accessibilityLabel={label} accessibilityHint="Double tap to skip" accessibilityLiveRegion="polite" style={[styles.wrap, { width, height: flapH + h }]}>
      <Animated.View style={[StyleSheet.absoluteFill, scene]}>
        <Animated.View style={[StyleSheet.absoluteFill, envelopeIn]}>
          <Animated.View style={[styles.layer, styles.fromBottom, openFlap]}><EnvelopeFlapOpen {...part} /></Animated.View>
          <View style={[styles.layer, { top: flapH }]}><EnvelopeBack {...part} /></View>
        </Animated.View>
        <Animated.View style={[styles.layer, { left: (width - sheetW) / 2, top: third }, sheet]}>
          <View style={[paper, styles.lines]}>
            {[0.9, 0.78, 0.84].map((w) => <View key={w} style={{ height: 3, borderRadius: 2, width: `${w * 100}%`, backgroundColor: s.ink, opacity: 0.35 }} />)}
          </View>
          <Animated.View style={[styles.layer, styles.fromTop, paper, styles.bottomEdge, { top: third }, foldUp]}>
            <StationeryEdge id={stationery} edge="foot" width={sheetW} />
            <Animated.View style={[reverse, backOfLower]} />
          </Animated.View>
          <Animated.View style={[styles.layer, styles.fromBottom, paper, { top: -third }, foldDown]}>
            <StationeryEdge id={stationery} edge="head" width={sheetW} />
            <Animated.View style={[reverse, backOfUpper]} />
          </Animated.View>
        </Animated.View>
        <Animated.View style={[StyleSheet.absoluteFill, envelopeIn]}>
          <View style={[styles.layer, { top: flapH }]}>
            <EnvelopeFront {...part} />
            <Animated.View style={[styles.layer, styles.fromTop, closedFlap]}><EnvelopeFlapClosed {...part} /></Animated.View>
            <Animated.View style={[styles.layer, { left: (width - sealSize) / 2, top: h * SEAL_Y - sealSize / 2 }, wax]}><SealArt id={seal} size={sealSize} /></Animated.View>
          </View>
        </Animated.View>
        <Animated.View style={[styles.layer, { top: flapH }, face]}>
          <EnvelopeFace {...part} name={name} />
          <Animated.View style={[styles.layer, { left: width * (1 - 0.07 - 0.19), top: h * 0.1 }, postage]}><StampArt id={stamp} size={width * 0.19} /></Animated.View>
        </Animated.View>
      </Animated.View>
    </Tap>
  );
}

const styles = StyleSheet.create({
  wrap: { alignSelf: 'center' },
  layer: { position: 'absolute', top: 0, left: 0 },
  lines: { justifyContent: 'center', gap: 13, paddingHorizontal: '10%' },
  bottomEdge: { justifyContent: 'flex-end', overflow: 'hidden' },
  fromTop: { transformOrigin: 'top' },
  fromBottom: { transformOrigin: 'bottom' },
});
