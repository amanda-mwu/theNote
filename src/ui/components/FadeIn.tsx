import { useEffect, type ReactNode } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useTheme } from '../theme';

export interface FadeInProps { children: ReactNode; duration: number; style?: StyleProp<ViewStyle> }

/** Appears once, on mount: give it a new `key` for new content. There at once with reduced motion. */
export function FadeIn({ children, duration, style }: FadeInProps) {
  const { reducedMotion } = useTheme();
  const p = useSharedValue(reducedMotion ? 1 : 0);
  useEffect(() => {
    p.value = withTiming(1, { duration: reducedMotion ? 0 : duration });
    return () => cancelAnimation(p);
  }, [p, duration, reducedMotion]);
  const shown = useAnimatedStyle(() => ({ opacity: p.value }));
  return <Animated.View style={[style, shown]}>{children}</Animated.View>;
}
