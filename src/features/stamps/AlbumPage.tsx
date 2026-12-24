import { StyleSheet, View } from 'react-native';

import { Icon, StampArt } from '@/art';
import type { STAMPS, StampId } from '@/domain/catalog';
import { Tap, Text } from '@/ui/components';
import { useTheme } from '@/ui/theme';

type Stamp = (typeof STAMPS)[number];

/** On the page a few words are enough; the spoken ones stand alone. */
const comesAfter = (givingDays: number) => (givingDays === 1 ? 'After your first giving day' : `After ${givingDays} giving days`);
const unlockText = (givingDays: number) =>
  givingDays === 1 ? 'Unlocks after your first day of giving' : `Unlocks after ${givingDays} days of giving`;

export interface AlbumPageProps {
  title: string;
  stamps: readonly Stamp[];
  owned: readonly StampId[];
  favorite: StampId;
  onChoose: (id: StampId) => void;
}

/** One sheet of the album: a place for every stamp, with the shape of those still to come. */
export function AlbumPage({ title, stamps, owned, favorite, onChoose }: AlbumPageProps) {
  const { colors, radii, shadows, largeText, fontScale } = useTheme();
  // The largest text sits beside its stamp: one column, but still short enough to look through.
  const beside = fontScale >= 1.8;
  const width = beside ? '100%' : largeText ? '50%' : '33.33%';
  const align = beside ? 'left' : 'center';
  const cell = [styles.cell, beside ? styles.beside : null, { width } as const];
  return (
    <View
      style={[
        styles.sheet,
        { backgroundColor: colors.artGround, borderColor: colors.border, borderRadius: radii.sm, boxShadow: shadows.raised },
      ]}
    >
      {/* The binding along the left edge. */}
      <View style={[styles.binding, { borderRightColor: colors.border, backgroundColor: colors.surfaceSunken }]}>
        {[0, 1, 2].map((hole) => (
          <View key={hole} style={[styles.hole, { backgroundColor: colors.background, borderColor: colors.border }]} />
        ))}
      </View>
      <View style={styles.content}>
        <Text variant="handSmall" accessibilityRole="header" color={colors.primary} style={styles.title}>{title}</Text>
        <View style={styles.grid}>
          {stamps.map((stamp) => {
            const mine = owned.includes(stamp.id);
            const chosen = mine && stamp.id === favorite;
            const words = mine ? (chosen ? 'Favorite' : null) : comesAfter(stamp.givingDays);
            const inside = (
              <>
                <View
                  style={[
                    styles.place,
                    {
                      borderRadius: radii.sm,
                      borderColor: chosen ? colors.primary : 'transparent',
                      backgroundColor: chosen ? colors.primarySoft : 'transparent',
                    },
                  ]}
                >
                  <StampArt id={stamp.id} size={62} locked={!mine} />
                </View>
                <View style={beside ? styles.right : styles.under}>
                  <Text variant="label" align={align} tone={mine ? 'ink' : 'muted'}>{stamp.name}</Text>
                  {words ? (
                    <View style={styles.words}>
                      {chosen ? <Icon name="check" size={15} strokeWidth={2.6} color={colors.primary} /> : null}
                      <Text variant="caption" align={align} tone={chosen ? 'primary' : 'muted'} style={styles.shrink}>
                        {words}
                      </Text>
                    </View>
                  ) : null}
                </View>
              </>
            );
            return mine ? (
              <Tap
                key={stamp.id}
                accessibilityRole="radio" accessibilityLabel={stamp.name} accessibilityState={{ checked: chosen }}
                onPress={() => {
                  if (!chosen) onChoose(stamp.id);
                }}
                ring="inside" style={[cell, { borderRadius: radii.sm }]}
                pressedStyle={{ backgroundColor: colors.surfacePressed }}
              >
                {inside}
              </Tap>
            ) : (
              <View key={stamp.id} accessible accessibilityLabel={`${stamp.name}. ${unlockText(stamp.givingDays)}`} style={cell}>
                {inside}
              </View>
            );
          })}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  sheet: { flexDirection: 'row', borderWidth: 1, overflow: 'hidden' },
  binding: { width: 22, borderRightWidth: 1, alignItems: 'center', justifyContent: 'space-around', paddingVertical: 24 },
  hole: { width: 10, height: 10, borderRadius: 5, borderWidth: 1 },
  content: { flex: 1, paddingVertical: 14, paddingHorizontal: 6, gap: 6 },
  title: { paddingHorizontal: 8 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 10 },
  cell: { alignItems: 'center', paddingVertical: 6, paddingHorizontal: 4, gap: 3 },
  beside: { flexDirection: 'row', gap: 14 },
  under: { alignItems: 'center', gap: 3 },
  right: { flex: 1, minWidth: 0, gap: 3 },
  place: { padding: 6, borderWidth: 2 },
  words: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  shrink: { flexShrink: 1 },
});
