import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { useAccount } from '@/data';
import { usePeople } from '@/features/letters/people';
import { Button, Chip, Sheet, SwitchRow, Text } from '@/ui/components';

import { NO_FILTERS, periods, type ArchiveFilters } from './filters';

export interface FilterSheetProps {
  visible: boolean;
  value: ArchiveFilters;
  onChange: (value: ArchiveFilters) => void;
  onClose: () => void;
  /** Off where only notes are shown: they have no answers. */
  withAnswers: boolean;
}

export function FilterSheet({ visible, value, onChange, onClose, withAnswers }: FilterSheetProps) {
  const people = usePeople();
  const since = useAccount()?.profile.created_at;
  const set = (patch: Partial<ArchiveFilters>) => onChange({ ...value, ...patch });
  return (
    <Sheet
      visible={visible} onClose={onClose} title="Narrow it down"
      footer={
        <>
          <Button label="Show letters" onPress={onClose} />
          <Button variant="quiet" label="Clear all" onPress={() => onChange(NO_FILTERS)} />
        </>
      }
    >
      {people.all.length > 0 ? (
        <Choice label="Person" value={value.person} onChange={(person) => set({ person })}
          options={[{ id: null, name: 'Anyone' }, ...people.all.map((c) => ({ id: c.user_id, name: people.name(c.user_id) }))]}
        />
      ) : null}
      <Choice label="Direction" value={value.direction} onChange={(direction) => set({ direction })}
        options={[{ id: 'any', name: 'Both' }, { id: 'received', name: 'Received' }, { id: 'sent', name: 'Sent' }]}
      />
      {withAnswers ? (
        <Choice label="Questions" value={value.answered} onChange={(answered) => set({ answered })}
          options={[{ id: 'any', name: 'All' }, { id: 'yes', name: 'With an answer' }, { id: 'no', name: 'Without an answer' }]}
        />
      ) : null}
      <Choice label="When" value={value.period} onChange={(period) => set({ period })} options={periods(since)} />
      <View style={styles.bleed}>
        <SwitchRow
          title="Only letters I put away" subtitle="The ones you took off Home" value={value.putAway}
          onValueChange={(putAway) => set({ putAway })}
        />
      </View>
    </Sheet>
  );
}

interface ChoiceProps<T extends string | null> {
  label: string;
  value: T;
  options: { id: T; name: string }[];
  onChange: (id: T) => void;
}

function Choice<T extends string | null>({ label, value, options, onChange }: ChoiceProps<T>): ReactNode {
  return (
    <View>
      <Text variant="label" tone="muted">{label}</Text>
      <View accessibilityRole="radiogroup" accessibilityLabel={label} style={styles.chips}>
        {options.map((o) => (
          <Chip key={o.id ?? 'any'} label={o.name} role="radio" selected={o.id === value} onPress={() => onChange(o.id)} />
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 8 },
  bleed: { marginHorizontal: -16 },
});
