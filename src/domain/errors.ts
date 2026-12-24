/** Error codes raised by the server, plus the ones the app produces itself. */
export const SERVER_ERRORS = [
  'not_signed_in',
  'no_profile',
  'profile_exists',
  'suspended',
  'consent_required',
  'age_ineligible',
  'guardian_required',
  'not_allowed',
  'not_found',
  'not_connected',
  'invalid_input',
  'invalid_code',
  'wrong_code',
  'too_long',
  'empty_text',
  'stamp_locked',
  'already_answered',
  'content_blocked',
  'rate_limited',
  'reauth_required',
  'sharing_paused',
] as const;

export type ServerErrorCode = (typeof SERVER_ERRORS)[number];
export type ErrorCode = ServerErrorCode | 'offline' | 'text_only' | 'check_failed' | 'update_needed' | 'unknown';

export class AppError extends Error {
  constructor(readonly code: ErrorCode) {
    super(code);
    this.name = 'AppError';
  }
}

/** Errors that trying again later can fix. Everything else needs the person to act. */
export const isTemporary = (code: ErrorCode) =>
  code === 'offline' || code === 'unknown' || code === 'rate_limited';

export const ERROR_TEXT: Record<ErrorCode, string> = {
  not_signed_in: 'Please sign in again to continue.',
  no_profile: 'Let’s finish setting up your account first.',
  profile_exists: 'This account is already set up.',
  suspended: 'This account is paused. You can send an appeal from this screen.',
  consent_required: 'A parent or guardian needs to give permission first.',
  age_ineligible: 'The Note is for people aged 12 and older.',
  guardian_required: 'At 12, a parent or guardian needs to set this up with you.',
  not_allowed: 'That isn’t available for this account.',
  not_found: 'We couldn’t find that. It may have been removed.',
  not_connected: 'You’re not connected with this person right now, so this can’t be sent.',
  invalid_input: 'Something there doesn’t look right. Please check it and try again.',
  invalid_code: 'That code doesn’t work. It may have expired or been used already.',
  too_long: 'That’s a little too long. Try trimming it down.',
  empty_text: 'Write a little something first.',
  stamp_locked: 'That stamp isn’t in your collection yet.',
  already_answered: 'This question already has an answer.',
  content_blocked: 'This can’t be sent because it includes language that could hurt someone.',
  rate_limited: 'That’s a lot at once. Please try again a bit later.',
  reauth_required: 'For your safety, please confirm with a new email code.',
  sharing_paused: 'Sending is paused by your parent or guardian.',
  text_only: 'Only words fit in here, no pictures or files. Please take that part out.',
  offline: 'You’re offline. Please try again when you’re connected.',
  wrong_code: 'That code didn’t match or has expired. You can ask for a new one.',
  check_failed: 'The security check didn’t finish, so nothing was sent. Check your connection and try again.',
  update_needed: 'This needs a newer version of The Note. Please update the app first.',
  unknown: 'Something went wrong on our side. Please try again.',
};
