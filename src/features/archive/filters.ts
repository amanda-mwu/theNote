import type { LetterFilters } from '@/data';
import { monthName, monthOf, monthParts, type Month } from '@/features/letters/format';

export type ArchiveSection = 'all' | 'notes' | 'questions' | 'favorites';
export const SECTIONS: { id: ArchiveSection; name: string }[] = [
  { id: 'all', name: 'Everything' },
  { id: 'notes', name: 'Notes' },
  { id: 'questions', name: 'Questions' },
  { id: 'favorites', name: 'Favorites' },
];

/** `any`, the last days, a calendar year such as `2026`, or from one month to another, both included. */
export type Period = 'any' | 'month' | 'quarter' | `${number}` | `${Month}..${Month}`;

export function nextMonth(month: Month, by: 1 | -1): Month {
  const [year, number] = monthParts(month);
  return monthOf(new Date(year, number - 1 + by, 1));
}
/** Both ends of a range of months; null for every other period. */
export const monthsOf = (period: Period) => (period.includes('..') ? (period.split('..') as [Month, Month]) : null);
/** From the month the account began to this one. */
export function allMonths(since: string | undefined, now = new Date()): [Month, Month] {
  const last = monthOf(now);
  const first = since ? monthOf(new Date(since)) : last;
  return [first < last ? first : last, last];
}

export function periodName(period: Period): string {
  const months = monthsOf(period);
  if (!months) return periods(undefined).find((p) => p.id === period)?.name ?? period;
  const [from, to] = months;
  return from === to ? monthName(from) : `${monthName(from)} to ${monthName(to)}`;
}

export interface ArchiveFilters {
  person: string | null;
  direction: 'any' | 'sent' | 'received';
  answered: 'any' | 'yes' | 'no';
  /** Only letters taken off Home. The archive always holds every letter. */
  putAway: boolean;
  period: Period;
}
export const NO_FILTERS: ArchiveFilters = { person: null, direction: 'any', answered: 'any', putAway: false, period: 'any' };

export function periods(since: string | undefined, now = new Date()): { id: Period; name: string }[] {
  const year = now.getFullYear();
  const first = Math.min(year, since ? new Date(since).getFullYear() : year);
  return [
    { id: 'any', name: 'Any time' },
    { id: 'month', name: 'Last 30 days' },
    { id: 'quarter', name: 'Last 3 months' },
    ...Array.from({ length: year - first + 1 }, (_, i) => ({ id: `${year - i}` as Period, name: String(year - i) })),
  ];
}

function range(period: Period, now: Date): Pick<LetterFilters, 'from' | 'before'> {
  if (period === 'any') return {};
  if (period === 'month' || period === 'quarter') {
    // From midnight, so that the filter stays the same while the screen is open.
    return { from: new Date(now.getFullYear(), now.getMonth(), now.getDate() - (period === 'month' ? 30 : 91)).toISOString() };
  }
  const months = monthsOf(period);
  if (months) {
    const [year, month] = monthParts(months[0]);
    const [lastYear, lastMonth] = monthParts(months[1]);
    return { from: new Date(year, month - 1, 1).toISOString(), before: new Date(lastYear, lastMonth, 1).toISOString() };
  }
  const year = Number(period);
  return { from: new Date(year, 0, 1).toISOString(), before: new Date(year + 1, 0, 1).toISOString() };
}

export function toLetterFilters(section: ArchiveSection, filters: ArchiveFilters, now = new Date()): LetterFilters {
  return {
    ...(section === 'notes' ? { kind: 'note' as const } : {}),
    ...(section === 'questions' ? { kind: 'question' as const } : {}),
    ...(section === 'favorites' ? { favorite: true } : {}),
    ...(filters.person ? { personId: filters.person } : {}),
    ...(filters.direction === 'any' ? {} : { direction: filters.direction }),
    // Notes have no answers, so the question would hide all of them.
    ...(filters.answered === 'any' || section === 'notes' ? {} : { answered: filters.answered === 'yes' }),
    ...(filters.putAway ? { archived: true } : {}),
    ...range(filters.period, now),
  };
}
