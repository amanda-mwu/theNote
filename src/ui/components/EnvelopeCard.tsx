import { memo } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import type { EnvelopeId, SealId, StampId, StationeryId } from '../../domain/catalog';
import { Icon, SealArt, StampArt, type IconName } from '../../art';
import { useTheme, type EnvelopeColors } from '../theme';
import { Tap } from './Tap';
import { Text } from './Text';

export interface EnvelopeCardProps {
  /** Who it is from (or to), handwritten on the envelope. */
  name: string;
  /** Line above the name: "A note from", "A question for". */
  caption: string;
  /** In front of the caption: tells a note, a question and an answer apart at a glance. */
  icon: IconName;
  /** Already formatted. */
  date: string;
  stationery: StationeryId;
  envelope: EnvelopeId;
  /** Answers have none. */
  stamp?: StampId | undefined;
  seal: SealId;
  /** Sealed shows the wax seal; opened shows the lining. */
  opened: boolean;
  /** Short state in words, for example "Not opened yet". */
  status?: string | undefined;
  statusIcon?: IconName | undefined;
  favorite?: boolean | undefined;
  /** Something the reader knows already, such as the question an answer belongs to. */
  about?: { label: string; text: string } | undefined;
  onPress: () => void;
}

const FLAP = 'M0 0 47 42Q56 50 47 58L0 100Z';
const SCALLOP = 'M0 0Q17 0 16 14.5 31 14 31 28.5 46 28 45 42 58 50 45 58 46 72 31 71.5 31 86 16 85.5 17 100 0 100Z';
const STRIPES = [0, 1].map((k) => Array.from({ length: 32 }, (_, i) => `M${(i * 2 + k) * 15 + 5} 0h9l-5 7h-9Z`).join(''));

const Airmail = ({ c, bottom }: { c: EnvelopeColors; bottom?: boolean }) => (
  <Svg width={960} height={7} viewBox="0 0 960 7" style={[styles.airmail, bottom ? { bottom: 0 } : { top: 0 }]}>
    <Path d={STRIPES[0]} fill={c.stripeA} /><Path d={STRIPES[1]} fill={c.stripeB} />
  </Svg>
);

/** One letter in a list, drawn as its own envelope with the flap at the left edge. */
export const EnvelopeCard = memo(function EnvelopeCard({
  name, caption, icon, date, stationery, envelope, stamp, seal, opened, status, statusIcon, favorite = false, about, onPress,
}: EnvelopeCardProps) {
  const t = useTheme();
  const c = t.envelope(stationery, envelope);
  const flap = envelope === 'scallop' ? SCALLOP : FLAP;
  const postage = stamp ? (
    <View style={t.largeText ? styles.postageBelow : styles.postage}>
      <Svg width={46} height={30} viewBox="0 0 46 30" style={styles.postmark}>
        <Path d="M1 6q6-5 12 0t12 0 12 0M1 14q6-5 12 0t12 0 12 0M1 22q6-5 12 0t12 0 12 0" stroke={c.ink} strokeOpacity={0.38} strokeWidth={1.5} fill="none" strokeLinecap="round" />
      </Svg>
      <View style={styles.stamp}><StampArt id={stamp} size={48} /></View>
    </View>
  ) : null;
  return (
    <Tap
      onPress={onPress}
      accessibilityLabel={[`${caption} ${name}`, about ? `${about.label}: ${about.text}` : null, date, status, favorite ? 'Favorite' : null].filter(Boolean).join(', ')}
      style={{ borderRadius: t.radii.sm, boxShadow: t.shadows.raised }}
      pressedStyle={styles.pressed}
    >
      <View style={[styles.body, { borderRadius: t.radii.sm, backgroundColor: c.base, borderColor: c.line }]}>
        {envelope === 'airmail' ? <><Airmail c={c} /><Airmail c={c} bottom /></> : null}
        <View style={styles.flap}>
          <Svg width="100%" height="100%" viewBox="0 0 58 100" preserveAspectRatio="none" style={styles.flapArt}>
            <Path d={flap} fill={c.ink} opacity={0.1} transform="translate(1.5 0)" />
            <Path d={flap} fill={opened ? c.lining : c.flap} stroke={c.line} strokeWidth={1.3} />
            {opened ? <Path d="M0 9 38 44Q44 50 38 56L0 91Z" fill={t.stationery(stationery).paper} stroke={c.line} strokeWidth={0.8} /> : null}
            {opened ? <Path d="M5 38h18M5 46h26M5 54h22M5 62h12" stroke={t.stationery(stationery).ink} strokeOpacity={0.5} strokeWidth={1.8} strokeLinecap="round" /> : null}
          </Svg>
          {opened ? null : <View style={styles.seal}><SealArt id={seal} size={42} /></View>}
        </View>
        <View style={styles.words}>
          <View style={styles.meta}>
            <Icon name={icon} color={c.ink} size={17} />
            <Text variant="caption" color={c.ink} style={styles.status}>{caption}</Text>
          </View>
          <Text variant="hand" color={c.ink} numberOfLines={3}>{name}</Text>
          {about ? (
            <View style={styles.about}>
              <Text variant="caption" color={c.ink}>{about.label}</Text>
              <Text variant="label" color={c.ink} numberOfLines={2}>{about.text}</Text>
            </View>
          ) : null}
          <View style={styles.meta}>
            <Text variant="caption" color={c.ink}>{date}</Text>
            {favorite ? <Icon name="heartFilled" color={c.ink} size={15} /> : null}
          </View>
          {status ? (
            <View style={styles.meta}>
              {statusIcon ? <Icon name={statusIcon} color={c.ink} size={17} /> : null}
              <Text variant="overline" color={c.ink} style={styles.status}>{status}</Text>
            </View>
          ) : null}
          {t.largeText ? postage : null}
        </View>
        {t.largeText ? null : postage}
      </View>
    </Tap>
  );
});

const styles = StyleSheet.create({
  pressed: { transform: [{ scale: 0.985 }] },
  body: { flexDirection: 'row', minHeight: 122, borderWidth: 1, overflow: 'hidden' },
  airmail: { position: 'absolute', left: 0 },
  flap: { width: 58, justifyContent: 'center' },
  // Out of the layout: on Android the drawing would otherwise stretch the card to the height of the screen.
  flapArt: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 },
  seal: { position: 'absolute', left: 29, top: '50%', marginTop: -21 },
  words: { flex: 1, minWidth: 0, justifyContent: 'center', paddingLeft: 22, paddingRight: 8, paddingVertical: 16, gap: 1 },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  status: { flexShrink: 1 },
  about: { paddingVertical: 4 },
  postage: { paddingTop: 15, paddingRight: 13, paddingLeft: 8 },
  postageBelow: { alignSelf: 'flex-start', marginTop: 10, paddingLeft: 24 },
  postmark: { position: 'absolute', left: -20, top: 24 },
  stamp: { transform: [{ rotate: '3deg' }] },
});
