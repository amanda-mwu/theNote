import { useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { StyleSheet, useWindowDimensions, View, type LayoutChangeEvent } from 'react-native';
import Animated, { cancelAnimation, Easing, useAnimatedReaction, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import type { EnvelopeId, SealId, StampId, StationeryId } from '../../domain/catalog';
import {
  ENVELOPE_RATIO, EnvelopeBack, EnvelopeFace, EnvelopeFlapClosed, EnvelopeFlapOpen, EnvelopeFront, FLAP_RATIO, SEAL_SCALE, SEAL_Y, SealArt,
  StationeryEdge,
} from '../../art';
import { useTheme } from '../theme';
import { mix, phase, type OnHaptic } from './motion';
import { Tap } from './Tap';
import { Text } from './Text';

export interface EnvelopeOpeningProps {
  stationery: StationeryId;
  envelope: EnvelopeId;
  seal: SealId;
  /** With a stamp it rests on its address side and turns over first; without one it shows its seal. */
  stamp?: StampId | undefined;
  /** The reader's own name, written on the address side. */
  name?: string | undefined;
  /** The letter: one `LetterPaper`. Mounted on the first tap; the folded sheet becomes exactly this. */
  children: ReactNode;
  /** What belongs below the letter. It comes last, so the words have a moment alone. */
  after?: ReactNode;
  /** Spoken name while closed, for example "Note from Grandma. Sealed." */
  label: string;
  hint?: string;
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

/** The timeline in ms. */
const TURNED = 280;
const UNSEALED = 500;
const FLAP_OPEN = 780;
const TAKEN_OUT = 1140;
const LAID_DOWN = 1460;
const HEAD_FROM = 1400;
const HEAD_OPEN = 1740;
const FOOT_FROM = 1660;
const FOOT_OPEN = 1940;
const WORDS = 2160;
const END = 2360;

/** How dark a panel gets while it stands up. */
const SHADE = 0.12;

/**
 * Tap: the envelope turns over, the seal breaks, the flap opens, a folded sheet comes out, unfolds in three and
 * is the letter. A second tap shows the letter at once; so does the first one with reduced motion.
 */
export function EnvelopeOpening({
  stationery, envelope, seal, stamp, name, children, after, label, hint = 'Opens the letter', prompt, onOpen, onOpened, onHaptic, width = 300,
}: EnvelopeOpeningProps) {
  const t = useTheme();
  const { reducedMotion, motion } = t;
  const s = t.stationery(stationery);
  const window = useWindowDimensions();
  const [stage, setStage] = useState<'closed' | 'opening' | 'open'>('closed');
  /** The letter's place, measured as soon as it is mounted, long before it is needed. */
  const [letter, setLetter] = useState<{ width: number; height: number }>();
  const [top, setTop] = useState(0);
  const wrap = useRef<ComponentRef<typeof View>>(null);
  const started = useRef(false);
  const finished = useRef(false);

  const start = stamp ? 0 : TURNED;
  const time = useSharedValue(start);
  /** 0 to 1 when the rest is skipped. */
  const skip = useSharedValue(0);
  const skippedAt = useSharedValue(0);

  const h = width / ENVELOPE_RATIO;
  const flapH = h * FLAP_RATIO;
  const sealSize = width * SEAL_SCALE;
  const part = { width, stationery, envelope };

  // The sheet covers the letter as far as it can be seen. Folded in three it is blank, so it may be squeezed to fit the envelope.
  const sheetW = letter?.width ?? width;
  const small = Math.min(1, (width * 0.88) / sheetW);
  const visible = Math.max(240, window.height - top);
  const sheetH = Math.min(letter?.height ?? h, visible);
  const whole = letter !== undefined && sheetH >= letter.height;
  const third = Math.floor(sheetH / 3);
  const packet = Math.min(third * small, h * 0.88);
  const flat = packet / third;
  // Centre of the folded sheet: in the pocket, pulled clear of the envelope (which gives way), and in its place.
  const inside = flapH + Math.max(h * 0.07 + packet / 2, h * 0.72 - packet / 2);
  const drop = Math.max(h * 0.2, packet + 6 - flapH);
  const outside = flapH + drop - 4 - packet / 2;
  const place = third * 1.5;

  const finish = () => {
    if (finished.current) return;
    finished.current = true;
    setStage('open');
    onOpened?.();
  };
  const cue = () => onHaptic?.('soft');
  const showNow = () => {
    skippedAt.value = time.value;
    cancelAnimation(time);
    skip.value = withTiming(1, { duration: motion.quick, easing: Easing.linear }, (done) => { if (done) scheduleOnRN(finish); });
  };
  const press = () => {
    if (finished.current) return;
    if (stage === 'opening') return showNow();
    if (started.current) return; // the same tap twice, before the screen could change
    started.current = true;
    onHaptic?.('tap');
    onOpen?.();
    wrap.current?.measureInWindow((_x, y) => setTop(Math.max(0, y || 0)));
    setStage('opening');
    if (reducedMotion) return showNow();
    time.value = withTiming(END, { duration: END - start, easing: Easing.linear }, (done) => { if (done) scheduleOnRN(finish); });
  };
  const measured = ({ nativeEvent: { layout } }: LayoutChangeEvent) => {
    if (stage === 'opening') setLetter({ width: layout.width, height: layout.height });
  };
  useAnimatedReaction(() => (time.value > FOOT_OPEN - 40 ? 2 : time.value > TURNED + 20 ? 1 : 0), (now, before) => {
    if (before !== null && now > before && skip.value === 0) scheduleOnRN(cue);
  });

  // Skipping early clears the envelope away before the letter appears, so the two are never seen through each other.
  const scene = useAnimatedStyle(() => ({ opacity: skippedAt.value < LAID_DOWN ? 1 - phase(skip.value, 0, 0.45) : 1 }));
  const words = useAnimatedStyle(() => ({ opacity: Math.max(phase(time.value, FOOT_OPEN, WORDS), phase(skip.value, 0.4, 1)) }));
  const rest = useAnimatedStyle(() => ({ opacity: Math.max(phase(time.value, WORDS, END), phase(skip.value, 0.4, 1)) }));

  const body = useAnimatedStyle(() => ({
    opacity: 1 - phase(time.value, TAKEN_OUT, LAID_DOWN - 100),
    transform: [{ translateY: drop * phase(time.value, FLAP_OPEN, TAKEN_OUT) + 48 * phase(time.value, TAKEN_OUT, LAID_DOWN) }],
  }));
  const face = useAnimatedStyle(() => ({
    opacity: time.value < TURNED / 2 ? 1 : 0, transform: [{ scaleX: Math.max(0.001, 1 - phase(time.value, 0, TURNED / 2)) }],
  }));
  const back = useAnimatedStyle(() => ({
    opacity: time.value < TURNED / 2 ? 0 : 1, transform: [{ scaleX: Math.max(0.001, phase(time.value, TURNED / 2, TURNED)) }],
  }));
  const leftSeal = useAnimatedStyle(() => {
    const k = phase(time.value, TURNED + 20, UNSEALED);
    return { opacity: 1 - phase(time.value, UNSEALED - 90, UNSEALED), transform: [{ translateX: -10 * k }, { translateY: 5 * k }, { rotate: `${-13 * k}deg` }] };
  });
  const rightSeal = useAnimatedStyle(() => {
    const k = phase(time.value, TURNED + 20, UNSEALED);
    return { opacity: 1 - phase(time.value, UNSEALED - 90, UNSEALED), transform: [{ translateX: 10 * k }, { translateY: 5 * k }, { rotate: `${13 * k}deg` }] };
  });
  const middle = (UNSEALED + FLAP_OPEN) / 2;
  const closedFlap = useAnimatedStyle(() => ({
    opacity: time.value > middle ? 0 : 1, transform: [{ scaleY: Math.max(0.001, 1 - phase(time.value, UNSEALED - 30, middle)) }],
  }));
  const openFlap = useAnimatedStyle(() => ({
    opacity: time.value < middle ? 0 : 1, transform: [{ scaleY: Math.max(0.001, phase(time.value, middle, FLAP_OPEN)) }],
  }));

  // The same folded sheet twice: between the two halves of the envelope, and in front once it is out.
  const inPocket = useAnimatedStyle(() => ({
    opacity: time.value < TAKEN_OUT ? 1 : 0,
    transform: [{ translateY: mix(inside, outside - drop, phase(time.value, FLAP_OPEN - 40, TAKEN_OUT)) - packet / 2 }],
  }));
  const sheet = useAnimatedStyle(() => {
    const k = phase(time.value, TAKEN_OUT, LAID_DOWN);
    return { opacity: time.value < TAKEN_OUT ? 0 : 1, transform: [{ translateY: mix(outside, place, k) - place }, { scaleX: mix(small, 1, k) }, { scaleY: mix(flat, 1, k) }] };
  });
  const head = useAnimatedStyle(() => ({ transform: [{ scaleY: mix(-1, 1, phase(time.value, HEAD_FROM, HEAD_OPEN)) }] }));
  const foot = useAnimatedStyle(() => ({ transform: [{ scaleY: mix(-1, 1, phase(time.value, FOOT_FROM, FOOT_OPEN)) }] }));
  const headReverse = useAnimatedStyle(() => ({ opacity: phase(time.value, HEAD_FROM, HEAD_OPEN) < 0.5 ? 1 : 0 }));
  const footReverse = useAnimatedStyle(() => ({ opacity: phase(time.value, FOOT_FROM, FOOT_OPEN) < 0.5 ? 1 : 0 }));
  const headShade = useAnimatedStyle(() => ({ opacity: SHADE * (1 - Math.abs(mix(-1, 1, phase(time.value, HEAD_FROM, HEAD_OPEN)))) }));
  const footShade = useAnimatedStyle(() => ({ opacity: SHADE * (1 - Math.abs(mix(-1, 1, phase(time.value, FOOT_FROM, FOOT_OPEN)))) }));

  const colors = { backgroundColor: s.paper, borderColor: s.paperEdge };
  const panel = [styles.layer, styles.sides, colors, { width: sheetW, height: third }];
  const reverse = [StyleSheet.absoluteFill, styles.outline, colors];
  const shade = [StyleSheet.absoluteFill, { backgroundColor: s.ink }];
  const half = [styles.half, { width: sealSize / 2, height: sealSize, top: h * SEAL_Y - sealSize / 2 }];
  const r = t.radii.paper;

  return (
    <View ref={wrap} collapsable={false} style={styles.full}>
      {stage === 'open' ? null : (
        <Tap
          onPress={press} accessibilityLabel={label} accessibilityHint={hint} accessibilityState={{ busy: stage === 'opening' }}
          style={[styles.tap, stage === 'opening' ? styles.behind : null]}
        >
          <Animated.View style={[styles.scene, scene]}>
            <Animated.View needsOffscreenAlphaCompositing style={[{ width, height: flapH + h }, body]}>
              <Animated.View style={[StyleSheet.absoluteFill, stamp ? back : null]}>
                <Animated.View style={[styles.layer, styles.fromBottom, openFlap]}><EnvelopeFlapOpen {...part} /></Animated.View>
                <View style={[styles.layer, { top: flapH }]}><EnvelopeBack {...part} /></View>
                {letter ? (
                  <Animated.View style={[styles.layer, styles.outline, colors, { left: (width - sheetW * small) / 2, width: sheetW * small, height: packet }, inPocket]} />
                ) : null}
                <View style={[styles.layer, { top: flapH }]}>
                  <EnvelopeFront {...part} />
                  <Animated.View style={[styles.layer, styles.fromTop, closedFlap]}><EnvelopeFlapClosed {...part} /></Animated.View>
                  <Animated.View style={[half, { left: (width - sealSize) / 2 }, leftSeal]}><SealArt id={seal} size={sealSize} /></Animated.View>
                  <Animated.View style={[half, { left: width / 2 }, rightSeal]}>
                    <View style={{ marginLeft: -sealSize / 2 }}><SealArt id={seal} size={sealSize} /></View>
                  </Animated.View>
                </View>
              </Animated.View>
              {stamp ? <Animated.View style={[styles.layer, { top: flapH }, face]}><EnvelopeFace {...part} stamp={stamp} name={name} /></Animated.View> : null}
            </Animated.View>
            {letter && !reducedMotion ? (
              <Animated.View style={[styles.layer, styles.untouchable, { width: sheetW, height: third * 3 }, sheet]}>
                <View style={[panel, styles.creases, { top: third }]} />
                <Animated.View style={[panel, styles.footPanel, whole ? styles.lastEdge : null, { top: third * 2, borderBottomLeftRadius: r, borderBottomRightRadius: r }, foot]}>
                  {whole ? <StationeryEdge id={stationery} edge="foot" width={sheetW - 2} /> : null}
                  <Animated.View style={[reverse, footReverse]} />
                  <Animated.View style={[shade, footShade]} />
                </Animated.View>
                <Animated.View style={[panel, styles.headPanel, { borderTopLeftRadius: r, borderTopRightRadius: r }, head]}>
                  <StationeryEdge id={stationery} edge="head" width={sheetW - 2} />
                  <Animated.View style={[reverse, headReverse]} />
                  <Animated.View style={[shade, headShade]} />
                </Animated.View>
              </Animated.View>
            ) : null}
          </Animated.View>
          {prompt && stage === 'closed' ? <Text tone="muted" align="center" style={styles.prompt}>{prompt}</Text> : null}
        </Tap>
      )}
      {stage === 'closed' ? null : (
        // In its final place from the start, only invisible, so nothing moves when the envelope is taken away.
        <View
          style={[styles.full, stage === 'opening' ? styles.untouchable : null]}
          accessibilityElementsHidden={stage === 'opening'} importantForAccessibility={stage === 'opening' ? 'no-hide-descendants' : 'auto'}
        >
          <Animated.View needsOffscreenAlphaCompositing={stage === 'opening'} onLayout={measured} style={words}>{children}</Animated.View>
          {after ? <Animated.View style={[styles.after, rest]}>{after}</Animated.View> : null}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  full: { width: '100%' },
  tap: { alignItems: 'center', borderRadius: 12 },
  behind: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  scene: { width: '100%', alignItems: 'center' },
  prompt: { paddingVertical: 20 },
  after: { marginTop: 18 },
  untouchable: { pointerEvents: 'none' },
  layer: { position: 'absolute', top: 0, left: 0 },
  outline: { borderWidth: 1, borderRadius: 4 },
  sides: { borderLeftWidth: 1, borderRightWidth: 1 },
  creases: { borderTopWidth: 1, borderBottomWidth: 1 },
  headPanel: { transformOrigin: 'bottom', borderTopWidth: 1, overflow: 'hidden' },
  footPanel: { transformOrigin: 'top', justifyContent: 'flex-end', overflow: 'hidden' },
  lastEdge: { borderBottomWidth: 1 },
  half: { position: 'absolute', overflow: 'hidden' },
  fromTop: { transformOrigin: 'top' },
  fromBottom: { transformOrigin: 'bottom' },
});
