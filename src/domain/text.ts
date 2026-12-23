import { LIMITS, type LetterKind } from './limits';

// NUL and halves of broken emoji cannot be stored.
const UNSTORABLE = /\u0000|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g;

/** Same rules as the database: trim the ends, NFC, count Unicode code points. */
export const cleanText = (text: string) => text.replace(UNSTORABLE, '').normalize('NFC').trim();
export const textLength = (text: string) => [...cleanText(text)].length;

export type TextProblem = 'empty_text' | 'too_long' | null;

export function checkText(text: string, limit: number): TextProblem {
  const length = textLength(text);
  if (length === 0) return 'empty_text';
  return length > limit ? 'too_long' : null;
}

export const letterLimit = (kind: LetterKind) => (kind === 'note' ? LIMITS.note : LIMITS.question);

/** Characters left, or null while there is still plenty of room. */
export function visibleCount(text: string, limit: number): number | null {
  const left = limit - textLength(text);
  return left <= LIMITS.countVisibleAt ? left : null;
}
