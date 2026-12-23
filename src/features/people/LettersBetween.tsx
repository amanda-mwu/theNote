import { useRouter } from 'expo-router';
import { StyleSheet, useWindowDimensions, View } from 'react-native';

import { ENVELOPE_RATIO, EnvelopeArt } from '@/art';
import { useArchive } from '@/data';
import type { Connection } from '@/domain/types';
import { isSealed } from '@/features/letters/format';
import { Tap, Text } from '@/ui/components';
import { routes } from '@/ui/routes';
import { useTheme } from '@/ui/theme';

const TILT = [-4, 2, 5];

/** The latest envelopes, loosely on a pile. The way to all letters with this person; never how many there are. */
export function LettersBetween({ person, name }: { person: Connection; name: string }) {
  const router = useRouter();
  const { width: screen } = useWindowDimensions();
  const { largeText, radii, colors } = useTheme();
  const { items } = useArchive('', { personId: person.user_id });
  if (items?.length === 0) {
    return person.active ? <Text tone="muted" align="center">Your first letter could be a small one.</Text> : null;
  }

  // Three of them, each 40% under the next, have to fit beside the page's margins.
  const width = Math.min(150, (screen - 48) / 2.2);
  const latest = (items ?? []).slice(0, largeText ? 1 : 3).reverse(); // the newest lies on top
  return (
    <Tap
      accessibilityRole="button" accessibilityLabel={`Everything between you and ${name}`} accessibilityHint="Opens the archive"
      onPress={() => router.push(routes.archive({ person: person.user_id }))}
      style={[styles.pile, { borderRadius: radii.md }]} pressedStyle={{ backgroundColor: colors.surfacePressed }}
    >
      <View style={[styles.row, { minHeight: width / ENVELOPE_RATIO }]}>
        {latest.map(({ letter }, i) => (
          <View key={letter.id} style={{ marginLeft: i > 0 ? width * -0.4 : 0, transform: [{ rotate: `${TILT[i] ?? 0}deg` }] }}>
            <EnvelopeArt width={width} stationery={letter.stationery} envelope={letter.envelope} seal={isSealed(letter) ? letter.seal : undefined} />
          </View>
        ))}
      </View>
      <Text variant="label" tone="primary" align="center">Everything between you and {name}</Text>
    </Tap>
  );
}

const styles = StyleSheet.create({
  pile: { alignItems: 'center', gap: 16, paddingVertical: 14, paddingHorizontal: 8 },
  row: { flexDirection: 'row' },
});
