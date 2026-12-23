/** Content and account limits. The database enforces the same values. */
export const LIMITS = {
  note: 1500,
  question: 400,
  answer: 1500,
  displayName: 40,
  nickname: 40,
  customLabel: 24,
  reportDetails: 1000,
  /** Show the character count once this many remain. */
  countVisibleAt: 200,
  minimumAge: 12,
} as const;

export const TERMS_VERSION = '2026-12-1';

export type LetterKind = 'note' | 'question';
