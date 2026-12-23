import { StyleSheet, View } from 'react-native';

import { Icon } from '@/art';
import type { StationeryId } from '@/domain/catalog';
import { LetterPaper, Text } from '@/ui/components';
import { useTheme } from '@/ui/theme';

export interface LetterTextProps {
  kind: 'note' | 'question' | 'answer';
  body: string;
  stationery: StationeryId;
  /** Small line at the top: who asks, or when it was written. */
  caption: string;
  signature?: string | undefined;
}

/** The person's words on their paper. A question looks different: a mark, larger type, no sign-off. */
export function LetterText({ kind, body, stationery, caption, signature }: LetterTextProps) {
  const theme = useTheme();
  const paper = theme.stationery(stationery);
  if (kind !== 'question') return <LetterPaper stationery={stationery} greeting={caption} body={body} signature={signature} />;
  return (
    <LetterPaper stationery={stationery}>
      <View style={styles.head}>
        <View style={[styles.mark, { borderColor: paper.accent }]}><Icon name="questions" size={26} color={paper.accent} /></View>
        <Text variant="label" color={paper.inkMuted} style={styles.caption}>{caption}</Text>
      </View>
      <Text variant="question" color={paper.ink} selectable>{body}</Text>
    </LetterPaper>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  mark: { width: 46, height: 46, borderRadius: 23, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  caption: { flex: 1 },
});
