import { StyleSheet, View } from 'react-native';

import { Tap, Text, TextField } from '@/ui/components';
import { TOUCH, useTheme } from '@/ui/theme';

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December',
];

export interface BirthMonthValue { month: number | null; year: string }
export const NO_BIRTH_MONTH: BirthMonthValue = { month: null, year: '' };

/** `YYYY-MM`, or null while something is missing. */
export const birthMonthText = ({ month, year }: BirthMonthValue): string | null =>
  month !== null && /^\d{4}$/.test(year) ? `${year}-${String(month).padStart(2, '0')}` : null;

export interface BirthMonthProps {
  value: BirthMonthValue;
  onChange: (value: BirthMonthValue) => void;
  error?: string | undefined;
  onSubmit?: (() => void) | undefined;
}

/** Starts empty and says nothing about which answer is needed. */
export function BirthMonth({ value, onChange, error, onSubmit }: BirthMonthProps) {
  const { colors, radii, largeText } = useTheme();
  const columns = largeText ? 3 : 4;
  return (
    <View style={styles.wrap}>
      <View style={styles.group}>
        <Text variant="label" accessible={false}>Month</Text>
        <View accessibilityRole="radiogroup" accessibilityLabel="Birth month" style={styles.months}>
          {MONTHS.map((name, i) => {
            const on = value.month === i + 1;
            return (
              <View key={name} style={[styles.cell, { width: `${100 / columns}%` }]}>
                <Tap
                  onPress={() => onChange({ ...value, month: i + 1 })}
                  accessibilityRole="radio" accessibilityLabel={name} accessibilityState={{ checked: on }}
                  style={[styles.month, {
                    borderRadius: radii.sm, backgroundColor: on ? colors.primarySoft : colors.surface,
                    borderColor: on ? colors.primary : colors.borderStrong, borderWidth: on ? 2.5 : 1.5,
                  }]}
                  pressedStyle={{ backgroundColor: colors.surfacePressed }}
                >
                  <Text variant={on ? 'bodyStrong' : 'body'} color={on ? colors.onPrimarySoft : colors.ink} align="center">{name.slice(0, 3)}</Text>
                </Tap>
              </View>
            );
          })}
        </View>
      </View>
      <TextField
        label="Year" value={value.year} error={error} placeholder="YYYY" keyboardType="number-pad" inputMode="numeric" maxLength={4}
        onChangeText={(text) => onChange({ ...value, year: text.replace(/\D/g, '') })} onSubmitEditing={onSubmit}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 18 },
  group: { gap: 6 },
  months: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -4 },
  cell: { padding: 4 },
  month: { minHeight: TOUCH, alignItems: 'center', justifyContent: 'center' },
});
