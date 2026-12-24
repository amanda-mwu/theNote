import { useEffect, type ReactElement, type ReactNode } from 'react';
import { StyleSheet, View, type DimensionValue } from 'react-native';
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import { Icon, Illustration, type IconName, type IllustrationId } from '../../art';
import { TOUCH, useTheme } from '../theme';
import { useAnnounce } from './announce';
import { Button, IconButton } from './Button';
import { Tap } from './Tap';
import { Text } from './Text';

interface Action { label: string; onPress: () => void; loading?: boolean }

export interface EmptyStateProps {
  /** One of the drawings, or something of one's own in their place. */
  illustration: IllustrationId | ReactElement;
  title: string;
  message?: string | undefined;
  action?: Action | undefined;
  secondaryAction?: Action | undefined;
  children?: ReactNode;
}

export function EmptyState({ illustration, title, message, action, secondaryAction, children }: EmptyStateProps) {
  const { largeText } = useTheme();
  return (
    <View style={styles.empty}>
      {typeof illustration === 'string' ? <Illustration id={illustration} width={largeText ? 180 : 236} /> : illustration}
      <View style={styles.emptyWords}>
        <Text variant="title" align="center">{title}</Text>
        {message ? <Text tone="muted" align="center">{message}</Text> : null}
      </View>
      {children}
      {action || secondaryAction ? (
        <View style={styles.actions}>
          {action ? <Button label={action.label} onPress={action.onPress} loading={action.loading} /> : null}
          {secondaryAction ? <Button variant="quiet" label={secondaryAction.label} onPress={secondaryAction.onPress} loading={secondaryAction.loading} /> : null}
        </View>
      ) : null}
    </View>
  );
}

export interface ErrorStateProps {
  title?: string;
  message: string;
  onRetry?: (() => void) | undefined;
  retryLabel?: string;
  retrying?: boolean;
  /** Use the resting-plane drawing when the cause is the connection. */
  offline?: boolean;
}

export function ErrorState({ title = 'Something spilled', message, onRetry, retryLabel = 'Try again', retrying = false, offline = false }: ErrorStateProps) {
  useAnnounce(`${title}. ${message}`);
  return (
    <View accessibilityLiveRegion="polite">
      <EmptyState
        illustration={offline ? 'offline' : 'error'} title={title} message={message}
        action={onRetry ? { label: retryLabel, onPress: onRetry, loading: retrying } : undefined}
      />
    </View>
  );
}

export interface SkeletonProps { width?: DimensionValue; height?: number; radius?: number }

/** One placeholder block. Breathes slowly; still when motion is reduced. */
export function Skeleton({ width = '100%', height = 16, radius = 8 }: SkeletonProps) {
  const { colors, reducedMotion } = useTheme();
  const o = useSharedValue(1);
  useEffect(() => {
    if (reducedMotion) o.value = 1;
    else o.value = withRepeat(withTiming(0.5, { duration: 900, easing: Easing.inOut(Easing.quad) }), -1, true);
    return () => cancelAnimation(o);
  }, [o, reducedMotion]);
  const style = useAnimatedStyle(() => ({ opacity: o.value }));
  return <Animated.View style={[{ width, height, borderRadius: radius, backgroundColor: colors.surfacePressed }, style]} />;
}

/** Placeholder with the outline of `EnvelopeCard`. Announces "Loading" once. */
export function EnvelopeListSkeleton({ count = 3 }: { count?: number }) {
  const { colors, radii } = useTheme();
  return (
    <View accessible accessibilityRole="progressbar" accessibilityLabel="Loading" style={styles.skeletons}>
      {Array.from({ length: count }, (_, i) => (
        <View key={i} style={[styles.skeleton, { borderColor: colors.border, borderRadius: radii.sm, backgroundColor: colors.surface }]}>
          <Skeleton width={42} height={42} radius={21} />
          <View style={styles.skeletonWords}><Skeleton width="45%" height={12} /><Skeleton width="80%" height={22} /><Skeleton width="35%" height={12} /></View>
          <Skeleton width={46} height={56} radius={3} />
        </View>
      ))}
    </View>
  );
}

export type BannerTone = 'info' | 'success' | 'warning' | 'danger';

export interface BannerProps {
  message: string;
  title?: string | undefined;
  tone?: BannerTone;
  icon?: IconName | undefined;
  action?: { label: string; onPress: () => void } | undefined;
  onDismiss?: (() => void) | undefined;
  /** It answers something this person just did, so it is said on iPhones too. Default for `danger` and `success`; the others stand on the page and are read there. */
  news?: boolean;
}

export function Banner({ message, title, tone = 'info', icon, action, onDismiss, news = tone === 'danger' || tone === 'success' }: BannerProps) {
  const { colors, radii } = useTheme();
  useAnnounce(news ? [title, message].filter(Boolean).join('. ') : undefined);
  const look = {
    info: { bg: colors.infoSoft, ink: colors.onInfoSoft, icon: 'info' },
    success: { bg: colors.successSoft, ink: colors.onSuccessSoft, icon: 'check' },
    warning: { bg: colors.warningSoft, ink: colors.onWarningSoft, icon: 'warning' },
    danger: { bg: colors.dangerSoft, ink: colors.onDangerSoft, icon: 'warning' },
  }[tone] as { bg: string; ink: string; icon: IconName };
  return (
    <View accessibilityLiveRegion="polite" style={[styles.banner, { backgroundColor: look.bg, borderRadius: radii.md }]}>
      <View style={styles.bannerIcon}><Icon name={icon ?? look.icon} color={look.ink} size={21} /></View>
      <View style={styles.bannerWords}>
        {title ? <Text variant="bodyStrong" color={look.ink}>{title}</Text> : null}
        <Text variant="label" color={look.ink}>{message}</Text>
        {action ? (
          // Not a pressable `Text`: Android gives one the focus, but Enter does nothing on it.
          <Tap onPress={action.onPress} accessibilityLabel={action.label} style={styles.bannerAction}>
            <Text variant="bodyStrong" color={look.ink} style={styles.underline}>{action.label}</Text>
          </Tap>
        ) : null}
      </View>
      {onDismiss ? <IconButton icon="close" label="Dismiss" size={19} color={look.ink} onPress={onDismiss} /> : null}
    </View>
  );
}

/** Shown under the header while there is no connection. Several tabs show it at once, so the tab bar says it. */
export const OfflineBanner = ({ message = 'You are offline. Letters will be sent when you are back.' }: { message?: string }) => (
  <Banner tone="warning" icon="offline" message={message} />
);

const styles = StyleSheet.create({
  empty: { alignItems: 'center', paddingVertical: 24, gap: 18, width: '100%' },
  emptyWords: { gap: 8, maxWidth: 380 },
  actions: { alignSelf: 'stretch', gap: 4, maxWidth: 380, width: '100%', marginHorizontal: 'auto' },
  skeletons: { gap: 14 },
  skeleton: { minHeight: 122, borderWidth: 1, padding: 16, flexDirection: 'row', alignItems: 'center', gap: 16 },
  skeletonWords: { flex: 1, gap: 9 },
  banner: { flexDirection: 'row', alignItems: 'flex-start', gap: 11, paddingLeft: 14, paddingRight: 6 },
  bannerIcon: { paddingVertical: 13 },
  bannerWords: { flex: 1, paddingVertical: 13, gap: 2 },
  // Reaches into the space around it, so that the banner stays low.
  bannerAction: { minHeight: TOUCH, minWidth: TOUCH, justifyContent: 'center', alignSelf: 'flex-start', borderRadius: 8, marginTop: -8, marginBottom: -12 },
  underline: { textDecorationLine: 'underline' },
});
