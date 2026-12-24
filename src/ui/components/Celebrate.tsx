import { useEffect, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useSharedValue, withDelay, withSequence, withTiming, type SharedValue } from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import type { StampId } from '../../domain/catalog';
import { Icon, STAMP_RATIO, StampArt, StampShadow } from '../../art';
import { TOUCH, useTheme } from '../theme';
import { land, mix, phase, type OnHaptic } from './motion';
import { useAnnounce } from './announce';
import { Tap } from './Tap';

const PETAL = 'M6 0C10 3 11 8 6 14 1 8 2 3 6 0Z';

/** A few paper petals leaving the centre. One petal per hook, so the count is fixed by the caller. */
const Petal = ({ p, angle, reach, color, size }: { p: SharedValue<number>; angle: number; reach: number; color: string; size: number }) => {
  const style = useAnimatedStyle(() => {
    const k = 1 - (1 - p.value) ** 3;
    return {
      opacity: p.value < 0.02 ? 0 : 1 - phase(p.value, 0.55, 1),
      transform: [
        { translateX: Math.cos(angle) * reach * k }, { translateY: Math.sin(angle) * reach * k + p.value * p.value * reach * 0.16 },
        { rotate: `${angle + Math.PI / 2 + p.value}rad` },
      ],
    };
  });
  return (
    <Animated.View style={[styles.petal, style]}>
      <Svg width={size} height={size * 1.2} viewBox="0 0 12 14"><Path d={PETAL} fill={color} /></Svg>
    </Animated.View>
  );
};

export interface StampUnlockProps {
  stamp: StampId;
  /** Spoken, for example "New stamp: Paper Crane". */
  label: string;
  /** Width of the stamp. Default 148. */
  size?: number;
  /** Off when celebrations are turned off: the stamp appears without petals. */
  celebrate?: boolean;
  onHaptic?: OnHaptic;
}

/** A new stamp is pressed onto the page. Plays on mount and holds no controls, so nothing has to wait for it. */
export function StampUnlock({ stamp, label, size = 148, celebrate = true, onHaptic }: StampUnlockProps) {
  const { colors, person, reducedMotion } = useTheme();
  const p = useSharedValue(0);
  const petals = useSharedValue(0);
  const haptic = useRef(onHaptic);
  useAnnounce(label, true); // after the words that it comes with
  useEffect(() => {
    haptic.current?.('success');
    p.value = withTiming(1, { duration: reducedMotion ? 200 : 480, easing: Easing.linear });
    if (!reducedMotion && celebrate) {
      petals.value = withDelay(260, withTiming(1, { duration: 1100, easing: Easing.linear }));
    }
    return () => { cancelAnimation(p); cancelAnimation(petals); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const style = useAnimatedStyle(() => {
    if (reducedMotion) return { opacity: p.value, transform: [{ scale: 1 }, { rotate: '-3deg' }] };
    const k = land(p.value, 0, 1);
    return { opacity: phase(p.value, 0, 0.3), transform: [{ scale: mix(1.55, 1, k) }, { rotate: `${mix(-14, -3, k)}deg` }] };
  });
  const tints = [colors.primary, person('butter').strong, person('sage').strong, person('peach').strong, person('lavender').strong];
  const box = { width: size * 1.7, height: (size / STAMP_RATIO) * 1.35 };
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={label} accessibilityLiveRegion="polite" style={[styles.center, box]}>
      {celebrate && !reducedMotion ? Array.from({ length: 14 }, (_, i) => (
        <Petal key={i} p={petals} angle={(i / 14) * Math.PI * 2 + (i % 2) * 0.2} reach={size * (0.82 + (i % 3) * 0.12)} color={tints[i % tints.length] ?? colors.primary} size={size * (0.075 + (i % 2) * 0.025)} />
      )) : null}
      <Animated.View style={style}>
        <View style={styles.shadow}><StampShadow size={size} /></View>
        <StampArt id={stamp} size={size} />
      </Animated.View>
    </View>
  );
}

export interface FavoriteButtonProps {
  value: boolean;
  onChange: (value: boolean) => void;
  onHaptic?: OnHaptic;
}

/** Outline becomes solid. Can be pressed again at any moment. */
export function FavoriteButton({ value, onChange, onHaptic }: FavoriteButtonProps) {
  const { colors, person, reducedMotion } = useTheme();
  const scale = useSharedValue(1);
  const petals = useSharedValue(0);
  const press = () => {
    onHaptic?.('tap');
    if (!reducedMotion) {
      scale.value = withSequence(withTiming(0.78, { duration: 80 }), withTiming(1.16, { duration: 130 }), withTiming(1, { duration: 130 }));
      petals.value = 0;
      if (!value) petals.value = withTiming(1, { duration: 550, easing: Easing.linear });
    }
    onChange(!value);
  };
  const style = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  const ink = value ? colors.primary : colors.ink;
  return (
    <Tap onPress={press} accessibilityRole="switch" accessibilityLabel="Favorite" accessibilityState={{ checked: value }} style={styles.heart}>
      {reducedMotion ? null : [0, 1, 2, 3, 4].map((i) => (
        <Petal key={i} p={petals} angle={(i / 5) * Math.PI * 2 - Math.PI / 2} reach={23} size={6} color={i % 2 ? person('butter').strong : ink} />
      ))}
      <Animated.View style={style}><Icon name={value ? 'heartFilled' : 'heart'} color={ink} size={25} /></Animated.View>
    </Tap>
  );
}

const styles = StyleSheet.create({
  center: { alignItems: 'center', justifyContent: 'center', alignSelf: 'center' },
  petal: { position: 'absolute' },
  shadow: { position: 'absolute', top: 3 },
  heart: { width: TOUCH, height: TOUCH, borderRadius: TOUCH / 2, alignItems: 'center', justifyContent: 'center' },
});
