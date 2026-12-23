import { LIMITS, type LetterKind } from './limits';

// NUL and halves of broken emoji cannot be stored.
const UNSTORABLE = /\u0000|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g;

// Characters that show nothing: joiners, marks for direction and style, fillers, tags. Same as private.invisible() in the database.
const INVISIBLE = '\\u00ad\\u034f\\u061c\\u115f\\u1160\\u17b4\\u17b5\\u180b-\\u180f\\u200b-\\u200f\\u202a-\\u202e\\u2060-\\u206f\\u2800\\u3164' +
  '\\ufe00-\\ufe0f\\ufeff\\uffa0\\ufff0-\\ufffb\\u{1bca0}-\\u{1bca3}\\u{1d173}-\\u{1d17a}\\u{e0000}-\\u{e0fff}';
const SHOWS_NOTHING = new RegExp(`^[\\s${INVISIBLE}]*$`, 'u');

/** Same rules as the database: trim the ends, NFC, count Unicode code points. */
export const cleanText = (text: string) => text.replace(UNSTORABLE, '').normalize('NFC').trim();
/** Zero also for text that shows nothing. */
export const textLength = (text: string) => (SHOWS_NOTHING.test(cleanText(text)) ? 0 : [...cleanText(text)].length);

export type TextProblem = 'empty_text' | 'too_long' | null;

export function checkText(text: string, limit: number): TextProblem {
  const length = textLength(text);
  if (length === 0) return 'empty_text';
  return length > limit ? 'too_long' : null;
}

// Names of people, nicknames and labels. Same as private.clean_line() in the database, where the reasons are.
const JOINED = '\\u0600-\\u06ff\\u0750-\\u077f\\u08a0-\\u08ff\\u0900-\\u0dff\\u2190-\\u2bff\\u{1f000}-\\u{1faff}';
const ALLOWED: [RegExp, string][] = [
  [/\u{1f3f4}[\u{e0030}-\u{e0039}\u{e0061}-\u{e007a}]{1,6}\u{e007f}/gu, '\u{1f3f4}'],
  [/([0-9#*])\ufe0f\u20e3/gu, '$1\u20e3'],
  [new RegExp(`(?<=[${JOINED}\\ufe0f])[\\u200c\\u200d](?=[${JOINED}])`, 'gu'), ''],
  [/([\u00a9\u00ae\u203c-\u2bff\u3030\u303d\u3297\u3299\u{1f000}-\u{1faff}])\ufe0f/gu, '$1'],
];
const HIDDEN = new RegExp(`[\\u0001-\\u001f\\u007f-\\u009f\\u2028\\u2029${INVISIBLE}]`, 'u');

/** A name as it will be stored: like other text, and spaces of every kind and number become one. */
export const cleanName = (text: string) => cleanText(text).replace(/[ \u00a0\u1680\u2000-\u200a\u202f\u205f\u3000]+/g, ' ');

/** `invalid_input`: it holds characters that cannot be seen. */
export function checkName(text: string, limit: number): TextProblem | 'invalid_input' {
  const name = cleanName(text);
  const problem = checkText(name, limit);
  if (problem) return problem;
  return HIDDEN.test(ALLOWED.reduce((rest, [pattern, by]) => rest.replace(pattern, by), name)) ? 'invalid_input' : null;
}

/** An address as it is sent and compared. */
export const cleanEmail = (email: string) => email.trim().toLowerCase();
export const sameEmail = (a: string, b: string) => cleanEmail(a) === cleanEmail(b);
/** Whether a clean address has the shape of one. */
export const isEmail = (email: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);

export const letterLimit = (kind: LetterKind) => (kind === 'note' ? LIMITS.note : LIMITS.question);

/** Characters left, or null while there is still plenty of room. */
export function visibleCount(text: string, limit: number): number | null {
  const left = limit - textLength(text);
  return left <= LIMITS.countVisibleAt ? left : null;
}
