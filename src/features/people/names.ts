import { checkName, cleanName, textLength } from '@/domain/text';

/** What to say about a name, nickname or label. `empty` is left out where nothing is a fine answer. */
export function nameError(text: string, limit: number, empty?: string): string | undefined {
  switch (checkName(text, limit)) {
    case 'empty_text': return empty;
    case 'too_long': return `Please keep it to ${limit} characters.`;
    case 'invalid_input': return 'There’s something in it that can’t be seen. Please type it once more.';
    default: return undefined;
  }
}

/** Null for nothing, also when it only looks like nothing. */
export const nameOrNull = (text: string) => (textLength(text) === 0 ? null : cleanName(text));
