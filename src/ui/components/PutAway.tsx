import { useEffect, useRef, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { useTheme } from '../theme';
import { mix, phase } from './motion';

export interface PutAwayProps {
  children: ReactNode;
  /** Set it once: the page is laid away. */
  away: boolean;
  /** Called when the page is gone: leave the screen here. */
  onDone: () => void;
}

/** A page that sinks out of sight, like paper into a drawer. With reduced motion it only fades. */
export function PutAway({ children, away, onDone }: PutAwayProps) {
  const { colors, motion, reducedMotion } = useTheme();
  const p = useSharedValue(0);
  const done = useRef(onDone);
  useEffect(() => {
    done.current = onDone;
  });
  useEffect(() => {
    if (!away) return;
    const finish = () => done.current();
    p.value = withTiming(1, { duration: reducedMotion ? motion.quick : motion.gentle, easing: Easing.linear }, (ended) => {
      if (ended) scheduleOnRN(finish);
    });
  }, [away, p, motion, reducedMotion]);
  const page = useAnimatedStyle(() => {
    if (reducedMotion) return { opacity: 1 - p.value };
    const k = phase(p.value, 0, 1);
    return { opacity: 1 - phase(p.value, 0.35, 1), transform: [{ translateY: 64 * k }, { scale: mix(1, 0.86, k) }] };
  });
  return (
    <View style={[styles.fill, { backgroundColor: colors.background }]}>
      <Animated.View style={[styles.fill, { pointerEvents: away ? 'none' : 'auto' }, page]}>{children}</Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({ fill: { flex: 1 } });
