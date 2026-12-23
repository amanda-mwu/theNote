import { LIMITS } from './limits';
import type { AgeBand } from './types';

export type AgeResult = AgeBand | 'too_young';

/**
 * Age band from a birth month (`YYYY-MM`). A birthday counts from the first day
 * of the following month, so nobody is treated as older than they are.
 * Returns null for a month that does not exist or lies in the future.
 */
export function ageBand(birthMonth: string, today = new Date()): AgeResult | null {
  const match = /^(\d{4})-(\d{2})$/.exec(birthMonth);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const months = (today.getUTCFullYear() - year) * 12 + (today.getUTCMonth() + 1 - month);
  if (month < 1 || month > 12 || months < 0 || months > 125 * 12) return null;
  const age = Math.floor((months - 1) / 12);
  if (age < LIMITS.minimumAge) return 'too_young';
  if (age < 13) return 'child';
  return age < 18 ? 'teen' : 'adult';
}
