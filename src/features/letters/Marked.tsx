import type { Range } from '@/data';
import { Text, type TextProps } from '@/ui/components';
import { useTheme } from '@/ui/theme';

export interface MarkedProps extends Omit<TextProps, 'children'> {
  text: string;
  ranges: Range[];
  /** Colour of the matches; they are also bold and underlined. */
  markColor?: string | undefined;
}

/** Text with search matches set apart. */
export function Marked({ text, ranges, markColor, ...rest }: MarkedProps) {
  const { fonts, colors } = useTheme();
  if (ranges.length === 0) return <Text {...rest}>{text}</Text>;
  const parts: React.ReactNode[] = [];
  let at = 0;
  for (const [start, end] of ranges) {
    parts.push(text.slice(at, start));
    parts.push(
      <Text key={start} {...rest} numberOfLines={undefined} style={{ fontFamily: fonts.bodyBold, textDecorationLine: 'underline', color: markColor ?? colors.primary }}>
        {text.slice(start, end)}
      </Text>,
    );
    at = end;
  }
  parts.push(text.slice(at));
  return <Text {...rest}>{parts}</Text>;
}

/** The part of a long text around its first match, with the matches moved along. */
export function excerpt(text: string, ranges: Range[], length = 220): { text: string; ranges: Range[] } {
  const first = ranges[0]?.[0] ?? 0;
  let start = 0;
  if (first > 70) {
    // Begins at a word, or at the match itself for languages without spaces.
    const space = text.slice(first - 50, first).search(/\s/);
    start = space === -1 ? first : first - 50 + space + 1;
  }
  let end = Math.min(text.length, Math.max(start + length, ranges[0]?.[1] ?? 0));
  // Never half of a character.
  if (end < text.length && /[\uDC00-\uDFFF]/.test(text[end]!)) end += 1;
  const lead = start > 0 ? '… ' : '';
  const flat = text.slice(start, end).replace(/[\r\n]/g, ' ');
  return {
    text: lead + flat + (end < text.length ? '…' : ''),
    ranges: ranges.flatMap(([from, to]): Range[] => {
      const [a, b] = [Math.max(from, start), Math.min(to, end)];
      return a < b ? [[a - start + lead.length, b - start + lead.length]] : [];
    }),
  };
}
