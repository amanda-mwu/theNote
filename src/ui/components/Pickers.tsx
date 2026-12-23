import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import {
  AVATARS, ENVELOPES, PERSON_COLORS, SEALS, STAMPS, STATIONERY,
  type AvatarId, type EnvelopeId, type PersonColor, type SealId, type StampId, type StationeryId,
} from '../../domain/catalog';
import { AvatarArt, avatarName, EnvelopeArt, Icon, SealArt, StampArt, StationerySwatch } from '../../art';
import { useTheme } from '../theme';
import { Tap } from './Tap';
import { Text } from './Text';

interface Option<T extends string> { id: T; name: string; art: ReactNode; locked?: string | undefined }

interface OptionsProps<T extends string> {
  label: string;
  options: readonly Option<T>[];
  value: T | null;
  onChange: (id: T) => void;
  /** Inner size of the picture. */
  cell: { width: number; height: number };
  /** Wrap into a grid instead of one scrolling row. */
  grid?: boolean;
  hideNames?: boolean;
}

/** Radio group of pictures. The chosen one has a ring and a tick. */
function Options<T extends string>({ label, options, value, onChange, cell, grid = false, hideNames = false }: OptionsProps<T>) {
  const { colors, radii, fontScale } = useTheme();
  const width = Math.round((cell.width + 20) * (hideNames ? 1 : Math.min(Math.max(fontScale, 1), 1.7)));
  const items = options.map((o) => {
    const on = o.id === value;
    return (
      <Tap
        key={o.id}
        onPress={() => onChange(o.id)}
        disabled={!!o.locked}
        accessibilityRole="radio"
        accessibilityLabel={o.locked ? `${o.name}. ${o.locked}` : o.name}
        accessibilityState={{ checked: on, disabled: !!o.locked }}
        style={[styles.option, { width, borderRadius: radii.md }]}
      >
        <View style={[styles.picture, { width: cell.width + 16, height: cell.height + 16, borderRadius: radii.md, borderColor: on ? colors.primary : 'transparent', backgroundColor: on ? colors.primarySoft : 'transparent' }]}>
          {o.art}
          {on ? <View style={[styles.tick, { backgroundColor: colors.primary, borderColor: colors.background }]}><Icon name="check" size={13} strokeWidth={3.2} color={colors.onPrimary} /></View> : null}
        </View>
        {hideNames ? null : <Text variant={on ? 'overline' : 'caption'} color={on ? colors.primary : colors.inkMuted} align="center">{o.name}</Text>}
        {o.locked ? <Text variant="caption" tone="muted" align="center">{o.locked}</Text> : null}
      </Tap>
    );
  });
  if (grid) return <View accessibilityRole="radiogroup" accessibilityLabel={label} style={styles.grid}>{items}</View>;
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} accessibilityRole="radiogroup" accessibilityLabel={label} style={styles.bleed} contentContainerStyle={styles.row}>
      {items}
    </ScrollView>
  );
}

export interface PickerProps<T extends string> { value: T; onChange: (id: T) => void }

/** Rows scroll sideways and bleed 16 px past their container, to the edge of a padded Screen. */
export const StationeryPicker = ({ value, onChange }: PickerProps<StationeryId>) => (
  <Options
    label="Stationery" value={value} onChange={onChange} cell={{ width: 76, height: 100 }}
    options={STATIONERY.map((s) => ({ ...s, art: <StationerySwatch id={s.id} width={76} height={100} /> }))}
  />
);

export const EnvelopePicker = ({ value, onChange, stationery }: PickerProps<EnvelopeId> & { stationery: StationeryId }) => (
  <Options
    label="Envelope" value={value} onChange={onChange} cell={{ width: 96, height: 64 }}
    options={ENVELOPES.map((e) => ({ ...e, art: <EnvelopeArt envelope={e.id} stationery={stationery} width={96} /> }))}
  />
);

export const SealPicker = ({ value, onChange }: PickerProps<SealId>) => (
  <Options
    label="Seal" value={value} onChange={onChange} cell={{ width: 56, height: 56 }}
    options={SEALS.map((s) => ({ ...s, art: <SealArt id={s.id} size={56} /> }))}
  />
);

export interface StampPickerProps extends PickerProps<StampId> {
  unlocked: readonly StampId[];
  /** Text under a locked stamp. Default "Locked". */
  lockedText?: ((stamp: (typeof STAMPS)[number]) => string) | undefined;
  /** Leave locked stamps out. */
  onlyUnlocked?: boolean;
  /** Wrap instead of scrolling, for the stamp book. */
  grid?: boolean;
}

export const StampPicker = ({ value, onChange, unlocked, lockedText, onlyUnlocked = false, grid = false }: StampPickerProps) => (
  <Options
    label="Stamp" value={value} onChange={onChange} cell={{ width: 60, height: 73 }} grid={grid}
    options={STAMPS.filter((s) => !onlyUnlocked || unlocked.includes(s.id)).map((s) => {
      const locked = !unlocked.includes(s.id);
      return { id: s.id, name: s.name, locked: locked ? lockedText?.(s) ?? 'Locked' : undefined, art: <StampArt id={s.id} size={60} locked={locked} /> };
    })}
  />
);

export const AvatarPicker = ({ value, onChange }: { value: AvatarId | null; onChange: (id: AvatarId) => void }) => (
  <Options
    label="Picture" grid hideNames value={value} onChange={onChange} cell={{ width: 60, height: 60 }}
    options={AVATARS.map((id) => ({ id, name: avatarName(id), art: <AvatarArt id={id} size={60} /> }))}
  />
);

const colorNames: Record<PersonColor, string> = { berry: 'Berry', blush: 'Blush', sage: 'Sage', lavender: 'Lavender', butter: 'Butter', peach: 'Peach' };

export const PersonColorPicker = ({ value, onChange }: { value: PersonColor | null; onChange: (id: PersonColor) => void }) => {
  const t = useTheme();
  return (
    <Options
      label="Color" value={value} onChange={onChange} cell={{ width: 40, height: 40 }}
      options={PERSON_COLORS.map((id) => ({
        id, name: colorNames[id],
        art: <View style={[styles.swatch, { backgroundColor: t.person(id).soft, borderColor: t.person(id).strong }]} />,
      }))}
    />
  );
};

const styles = StyleSheet.create({
  bleed: { marginHorizontal: -16, flexGrow: 0 },
  row: { paddingHorizontal: 12, paddingVertical: 4, gap: 4 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 6 },
  option: { alignItems: 'center', gap: 4, paddingBottom: 4, minHeight: 48 },
  picture: { alignItems: 'center', justifyContent: 'center', borderWidth: 2 },
  tick: { position: 'absolute', right: -6, top: -4, width: 24, height: 24, borderRadius: 12, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  swatch: { width: 40, height: 40, borderRadius: 20, borderWidth: 3 },
});
