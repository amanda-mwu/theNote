import { AppError, SERVER_ERRORS, type ErrorCode, type ServerErrorCode } from '@/domain/errors';

const isServerCode = (value: unknown): value is ServerErrorCode =>
  typeof value === 'string' && (SERVER_ERRORS as readonly string[]).includes(value);

/** Turns a failed function call into one of our codes. `status` 0 means no answer arrived. */
export function toErrorCode(error: { message?: string; code?: string }, status: number): ErrorCode {
  if (isServerCode(error.message)) return error.message;
  if (status === 0) return 'offline';
  if (status === 401) return 'not_signed_in';
  if (status === 429) return 'rate_limited';
  if (error.code === '42501') return 'not_allowed';
  if (error.code?.startsWith('22')) return 'invalid_input';
  return 'unknown';
}

export const errorCode = (error: unknown): ErrorCode => (error instanceof AppError ? error.code : 'unknown');

/** The whole account is affected, not one item: stop and check the account instead. */
export const isAccountError = (code: ErrorCode) =>
  code === 'not_signed_in' || code === 'no_profile' || code === 'suspended' || code === 'consent_required';
