import type { ComponentProps } from 'react';

import type { LetterKind } from '@/domain/limits';
import { CharacterCount, LetterInput, LetterPaper, SegmentedControl } from '@/ui/components';
import { useTheme } from '@/ui/theme';

export interface WritingPaperProps extends ComponentProps<typeof LetterInput> {
  value: string;
  limit: number;
  /** Smallest height of the writing area. */
  minHeight: number;
}

/** A sheet to write on, with the characters left once the limit is near. */
export function WritingPaper({ limit, minHeight, ...input }: WritingPaperProps) {
  const theme = useTheme();
  return (
    <LetterPaper stationery={input.stationery} minHeight={minHeight}>
      <LetterInput {...input} />
      <CharacterCount value={input.value} limit={limit} color={theme.stationery(input.stationery).inkMuted} />
    </LetterPaper>
  );
}

export const KindSwitch = ({ value, onChange }: { value: LetterKind; onChange: (kind: LetterKind) => void }) => (
  <SegmentedControl
    label="Note or question" value={value} onChange={onChange}
    options={[{ value: 'note', label: 'Note', icon: 'note' }, { value: 'question', label: 'Question', icon: 'questions' }]}
  />
);
