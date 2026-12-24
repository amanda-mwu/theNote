import { StyleSheet } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withSequence, withTiming, type SharedValue } from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import { Icon } from '../../art';
import { TOUCH, useTheme } from '../theme';
import { phase, type OnHaptic } from './motion';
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

export interface FavoriteButtonProps {
  value: boolean;
  onChange: (value: boolean) => void;
  /** Off when celebrations are turned off: the heart fills without petals. */
  celebrate?: boolean;
  onHaptic?: OnHaptic;
}

/** Outline becomes solid. Can be pressed again at any moment. */
export function FavoriteButton({ value, onChange, celebrate = true, onHaptic }: FavoriteButtonProps) {
  const { colors, person, reducedMotion } = useTheme();
  const falling = celebrate && !reducedMotion;
  const scale = useSharedValue(1);
  const petals = useSharedValue(0);
  const press = () => {
    onHaptic?.('tap');
    if (!reducedMotion) {
      scale.value = withSequence(withTiming(0.78, { duration: 80 }), withTiming(1.16, { duration: 130 }), withTiming(1, { duration: 130 }));
      petals.value = 0;
      if (!value && falling) petals.value = withTiming(1, { duration: 550, easing: Easing.linear });
    }
    onChange(!value);
  };
  const style = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  const ink = value ? colors.primary : colors.ink;
  return (
    <Tap onPress={press} accessibilityRole="switch" accessibilityLabel="Favorite" accessibilityState={{ checked: value }} style={styles.heart}>
      {!falling ? null : [0, 1, 2, 3, 4].map((i) => (
        <Petal key={i} p={petals} angle={(i / 5) * Math.PI * 2 - Math.PI / 2} reach={23} size={6} color={i % 2 ? person('butter').strong : ink} />
      ))}
      <Animated.View style={style}><Icon name={value ? 'heartFilled' : 'heart'} color={ink} size={25} /></Animated.View>
    </Tap>
  );
}

const styles = StyleSheet.create({
  petal: { position: 'absolute' },
  heart: { width: TOUCH, height: TOUCH, borderRadius: TOUCH / 2, alignItems: 'center', justifyContent: 'center' },
});
