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

/** Digits of a code that comes by email; `otp_length` of the auth service. */
export const EMAIL_CODE_LENGTH = 8;
/** Digits of the code a guardian tells their child. */
export const PAIRING_CODE_LENGTH = 6;
/** Days until a new recovery code works. The server decides; this is for the words. */
export const RECOVERY_WAIT_DAYS = 7;

export const TERMS_VERSION = '2026-12-1';

export type LetterKind = 'note' | 'question';
