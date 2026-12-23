import { StyleSheet, useWindowDimensions, View } from 'react-native';

import { EnvelopeArt } from '@/art';
import type { StampId } from '@/domain/catalog';
import type { LetterStyle } from '@/domain/types';
import { Section } from '@/features/settings/parts';
import { EnvelopePicker, SealPicker, StampPicker } from '@/ui/components';
import { MAX_CONTENT_WIDTH } from '@/ui/theme';

export interface EnvelopeChoicesProps {
  style: LetterStyle;
  /** Written on the front. */
  name: string;
  stamps: StampId[];
  onChange: (patch: Partial<LetterStyle>) => void;
}

/** Envelope, stamp and seal, with the result from both sides on top. */
export function EnvelopeChoices({ style, name, stamps, onChange }: EnvelopeChoicesProps) {
  const { width } = useWindowDimensions();
  const side = Math.min(260, (Math.min(width, MAX_CONTENT_WIDTH) - 32 - 14) / 2);
  const part = { width: side, stationery: style.stationery, envelope: style.envelope };
  return (
    <>
      <View accessible accessibilityRole="image" accessibilityLabel="Your envelope from the front and the back" style={styles.preview}>
        <EnvelopeArt {...part} side="front" stamp={style.stamp} name={name} />
        <EnvelopeArt {...part} side="back" seal={style.seal} />
      </View>
      <Section title="Envelope">
        <EnvelopePicker value={style.envelope} stationery={style.stationery} onChange={(envelope) => onChange({ envelope })} />
      </Section>
      <Section title="Stamp">
        <StampPicker
          value={style.stamp} unlocked={stamps} onChange={(stamp) => onChange({ stamp })}
          lockedText={(s) => (s.givingDays === 1 ? 'After your first letter' : `After ${s.givingDays} days of writing`)}
        />
      </Section>
      <Section title="Seal">
        <SealPicker value={style.seal} onChange={(seal) => onChange({ seal })} />
      </Section>
    </>
  );
}

const styles = StyleSheet.create({
  preview: { flexDirection: 'row', justifyContent: 'center', gap: 14, paddingVertical: 6 },
});
