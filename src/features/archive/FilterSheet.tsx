import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { useAccount } from '@/data';
import { monthName, type Month } from '@/features/letters/format';
import { usePeople } from '@/features/letters/people';
import { Button, Chip, IconButton, Sheet, SwitchRow, Text, useAnnounceChange } from '@/ui/components';

import { allMonths, monthsOf, nextMonth, NO_FILTERS, periods, type ArchiveFilters, type Period } from './filters';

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
  const months = monthsOf(value.period);
  const [first, last] = allMonths(since);
  const own: Period = months ? value.period : `${first}..${last}`;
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
      <Choice
        label="When" value={value.period} onChange={(period) => set({ period })}
        options={[...periods(since), { id: own, name: 'Choose months' }]}
      />
      {months ? (
        <View>
          <MonthStep label="From" value={months[0]} min={first} max={months[1]} onChange={(from) => set({ period: `${from}..${months[1]}` })} />
          <MonthStep label="To" value={months[1]} min={months[0]} max={last} onChange={(to) => set({ period: `${months[0]}..${to}` })} />
        </View>
      ) : null}
      <View style={styles.bleed}>
        <SwitchRow
          title="Only letters I put away" subtitle="The ones you took off Home" value={value.putAway}
          onValueChange={(putAway) => set({ putAway })}
        />
      </View>
    </Sheet>
  );
}

interface MonthStepProps { label: string; value: Month; min: Month; max: Month; onChange: (month: Month) => void }

/** One end of the range, a month at a time. It can't pass the other end. */
function MonthStep({ label, value, min, max, onChange }: MonthStepProps) {
  const words = `${label} ${monthName(value)}`;
  useAnnounceChange(words);
  return (
    <View style={styles.step}>
      <Text accessibilityLiveRegion="polite" style={styles.month}>{words}</Text>
      <IconButton icon="minus" label={`${label}: one month earlier`} disabled={value <= min} onPress={() => onChange(nextMonth(value, -1))} />
      <IconButton icon="plus" label={`${label}: one month later`} disabled={value >= max} onPress={() => onChange(nextMonth(value, 1))} />
    </View>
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
  step: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  month: { flex: 1 },
});
