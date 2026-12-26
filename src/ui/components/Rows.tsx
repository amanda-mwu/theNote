import { useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useDerivedValue, withTiming } from 'react-native-reanimated';
import type { AvatarId, PersonColor } from '../../domain/catalog';
import { AvatarArt, Icon, type IconName } from '../../art';
import { TOUCH, useTheme } from '../theme';
import { useAnnounceChange } from './announce';
import { IconButton } from './Button';
import { Dot } from './Dot';
import { Tap } from './Tap';
import { Text } from './Text';

export interface AvatarProps {
  id: AvatarId;
  /** Default 48. */
  size?: number;
  /** The colour this person was given: backdrop and ring. */
  color?: PersonColor | null | undefined;
}

/** Silent for screen readers: the person's name always stands next to it. */
export function Avatar({ id, size = 48, color }: AvatarProps) {
  const t = useTheme();
  const p = color ? t.person(color) : null;
  const ring = p ? Math.max(2, size * 0.05) : 0;
  return (
    <View
      accessible={false}
      style={{ width: size, height: size, borderRadius: size / 2, borderWidth: ring, borderColor: p?.strong, padding: ring ? 1.5 : 0 }}
    >
      <AvatarArt id={id} size={size - ring * 2 - (ring ? 3 : 0)} ground={p?.soft} />
    </View>
  );
}

export interface ChipProps {
  label: string;
  onPress: () => void;
  /** Leave undefined for a plain action chip. */
  selected?: boolean | undefined;
  icon?: IconName | undefined;
  /** `radio` when only one of the group can be chosen. Default `checkbox` if `selected` is set. */
  role?: 'radio' | 'checkbox';
  /** Shows a cross; pressing the chip then removes it. */
  removable?: boolean;
  disabled?: boolean;
}

export function Chip({ label, onPress, selected, icon, role = 'checkbox', removable = false, disabled = false }: ChipProps) {
  const { colors } = useTheme();
  const ink = disabled ? colors.inkFaint : selected ? colors.onPrimarySoft : colors.ink;
  const lead: IconName | undefined = selected ? 'check' : icon;
  return (
    <Tap
      onPress={onPress}
      disabled={disabled}
      accessibilityRole={selected === undefined ? 'button' : role}
      accessibilityLabel={removable ? `Remove ${label}` : label}
      accessibilityState={selected === undefined ? { disabled } : { disabled, checked: selected }}
      style={styles.chipTarget}
    >
      <View style={[styles.chip, { backgroundColor: selected ? colors.primarySoft : colors.surface, borderColor: selected ? colors.primary : colors.borderStrong }]}>
        {lead ? <Icon name={lead} size={17} color={ink} strokeWidth={selected ? 2.2 : 1.75} /> : null}
        <Text variant="label" color={ink} style={styles.shrink}>{label}</Text>
        {removable ? <Icon name="close" size={15} color={ink} /> : null}
      </View>
    </Tap>
  );
}

export interface SegmentedControlProps<T extends string> {
  /** Spoken name of the group. */
  label: string;
  /** `dot` puts a small dot beside the words and is what a screen reader says for it. Never a number. */
  options: readonly { value: T; label: string; icon?: IconName; dot?: string | undefined }[];
  value: T;
  onChange: (value: T) => void;
  /** Every choice as wide as its words, for words of very different length. They wrap when they don't fit. */
  byWords?: boolean;
}

/** Two to four choices. Stacks at large text sizes. */
export function SegmentedControl<T extends string>({ label, options, value, onChange, byWords = false }: SegmentedControlProps<T>) {
  const { colors, radii, shadows, largeText } = useTheme();
  return (
    <View
      accessibilityRole="radiogroup" accessibilityLabel={label}
      style={[styles.segments, byWords ? styles.wrap : null, { flexDirection: largeText ? 'column' : 'row', backgroundColor: colors.surfaceSunken, borderColor: colors.border, borderRadius: radii.md }]}
    >
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Tap
            key={o.value}
            onPress={() => { if (!on) onChange(o.value); }}
            accessibilityRole="radio" accessibilityLabel={o.dot ? `${o.label}, ${o.dot}` : o.label} accessibilityState={{ checked: on }}
            style={[
              styles.segment, largeText ? null : byWords ? styles.grow : styles.fill,
              { borderRadius: radii.md - 4, borderColor: on ? colors.primary : 'transparent', backgroundColor: on ? colors.surface : 'transparent', boxShadow: on ? shadows.paper : shadows.none },
            ]}
          >
            {o.icon ? <Icon name={o.icon} size={19} color={on ? colors.primary : colors.inkMuted} tint={on ? colors.primarySoft : undefined} /> : null}
            <Text variant={on ? 'overline' : 'label'} color={on ? colors.primary : colors.inkMuted} align="center" style={[styles.shrink, styles.segmentText]}>{o.label}</Text>
            {o.dot ? <Dot /> : null}
          </Tap>
        );
      })}
    </View>
  );
}

export interface ListRowProps {
  title: string;
  subtitle?: string | undefined;
  icon?: IconName | undefined;
  /** Anything else in front, such as an Avatar. Wins over `icon`. */
  leading?: ReactNode;
  /** Current value, shown before the chevron. */
  value?: string | undefined;
  /** Replaces the chevron. */
  trailing?: ReactNode;
  /** Without it the row is plain text. */
  onPress?: (() => void) | undefined;
  tone?: 'default' | 'danger';
  disabled?: boolean;
  accessibilityLabel?: string | undefined;
  accessibilityHint?: string | undefined;
}

export function ListRow({
  title, subtitle, icon, leading, value, trailing, onPress, tone = 'default', disabled = false, accessibilityLabel, accessibilityHint,
}: ListRowProps) {
  const { colors, largeText } = useTheme();
  const ink = disabled ? colors.inkFaint : tone === 'danger' ? colors.danger : colors.ink;
  const inside = (
    <>
      {leading ?? (icon ? <Icon name={icon} color={ink} /> : null)}
      <View style={[styles.rowWords, largeText ? null : styles.rowLine]}>
        <View style={largeText ? null : styles.rowMain}>
          <Text variant="body" color={ink}>{title}</Text>
          {subtitle ? <Text variant="caption" tone="muted">{subtitle}</Text> : null}
        </View>
        {value ? <Text variant="body" tone="muted" style={largeText ? null : styles.value}>{value}</Text> : null}
      </View>
      {trailing ?? (onPress && tone !== 'danger' ? <Icon name="chevronRight" size={19} color={colors.inkFaint} /> : null)}
    </>
  );
  if (!onPress) return <View style={styles.row}>{inside}</View>;
  return (
    <Tap
      onPress={onPress} disabled={disabled}
      accessibilityLabel={accessibilityLabel ?? [title, value, subtitle].filter(Boolean).join(', ')}
      accessibilityHint={accessibilityHint}
      ring="inside" style={styles.row} pressedStyle={{ backgroundColor: colors.surfacePressed }}
    >
      {inside}
    </Tap>
  );
}

export interface SwitchRowProps {
  title: string;
  subtitle?: string | undefined;
  icon?: IconName | undefined;
  value: boolean;
  onValueChange: (value: boolean) => void;
  disabled?: boolean;
}

/** The whole row is the switch. The thumb carries a tick when on. */
export function SwitchRow({ title, subtitle, icon, value, onValueChange, disabled = false }: SwitchRowProps) {
  const { colors, reducedMotion, motion, largeText } = useTheme();
  const x = useDerivedValue(() => withTiming(value ? 22 : 0, { duration: reducedMotion ? 0 : motion.quick }), [value, reducedMotion]);
  const thumb = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));
  return (
    <Tap
      onPress={() => onValueChange(!value)} disabled={disabled}
      accessibilityRole="switch" accessibilityLabel={title} accessibilityHint={subtitle} accessibilityState={{ checked: value, disabled }}
      ring="inside" style={styles.row} pressedStyle={{ backgroundColor: colors.surfacePressed }}
    >
      {icon && !largeText ? <Icon name={icon} color={disabled ? colors.inkFaint : colors.ink} /> : null}
      <View style={styles.rowWords}>
        <Text variant="body" color={disabled ? colors.inkFaint : colors.ink}>{title}</Text>
        {subtitle ? <Text variant="caption" tone="muted">{subtitle}</Text> : null}
      </View>
      <View style={[styles.track, { backgroundColor: value ? colors.primary : colors.surfaceSunken, borderColor: value ? colors.primary : colors.borderStrong, opacity: disabled ? 0.5 : 1 }]}>
        <Animated.View style={[styles.thumb, { backgroundColor: value ? colors.onPrimary : colors.borderStrong }, thumb]}>
          {value ? <Icon name="check" size={15} strokeWidth={2.8} color={colors.primary} /> : null}
        </Animated.View>
      </View>
    </Tap>
  );
}

export interface SectionHeaderProps {
  title: string;
  subtitle?: string | undefined;
  /** An explanation behind a question mark. A tap shows it, the next one hides it. */
  help?: string | undefined;
}

export function SectionHeader({ title, subtitle, help }: SectionHeaderProps) {
  const { largeText } = useTheme();
  const [helping, setHelping] = useState(false);
  useAnnounceChange(helping ? help : undefined);
  return (
    <View style={[largeText ? styles.sectionStack : styles.section, largeText || subtitle ? styles.sectionApart : null]}>
      <View style={largeText ? null : styles.rowWords}>
        {help ? (
          <View style={styles.helped}>
            <Text variant="heading" style={styles.shrink}>{title}</Text>
            <IconButton icon="help" label={`What is “${title}” for?`} expanded={helping} size={22} onPress={() => setHelping(!helping)} />
          </View>
        ) : <Text variant="heading">{title}</Text>}
        {help && helping ? <Text variant="caption" tone="muted" accessibilityLiveRegion="polite">{help}</Text> : null}
        {subtitle ? <Text variant="caption" tone="muted" style={styles.sectionNote}>{subtitle}</Text> : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  shrink: { flexShrink: 1 },
  fill: { flex: 1 },
  chipTarget: { minHeight: TOUCH, paddingVertical: 4, justifyContent: 'center', borderRadius: 24, maxWidth: '100%' },
  chip: { minHeight: 38, borderRadius: 19, borderWidth: 1.5, paddingHorizontal: 14, paddingVertical: 6, flexDirection: 'row', alignItems: 'center', gap: 6 },
  helped: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  segments: { padding: 3, gap: 3, borderWidth: 1 },
  wrap: { flexWrap: 'wrap' },
  grow: { flexGrow: 1 },
  segment: { minHeight: TOUCH, borderWidth: 1.5, paddingHorizontal: 8, paddingVertical: 6, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  segmentText: { fontSize: 15, lineHeight: 20, letterSpacing: 0 },
  row: { minHeight: 58, paddingHorizontal: 16, paddingVertical: 11, flexDirection: 'row', alignItems: 'center', gap: 14 },
  rowWords: { flex: 1, minWidth: 0 },
  rowLine: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  rowMain: { flexGrow: 1, flexShrink: 1 },
  value: { flexShrink: 1, textAlign: 'right' },
  track: { width: 52, height: 30, borderRadius: 15, borderWidth: 1.5, justifyContent: 'center', paddingHorizontal: 2.5 },
  thumb: { width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  sectionStack: { gap: 2 },
  // One plain line gets this room from its height; anything taller would sit too close to what is above.
  sectionApart: { paddingTop: 8 },
  sectionNote: { paddingTop: 2, paddingBottom: 4 },
  section: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: TOUCH },
});
