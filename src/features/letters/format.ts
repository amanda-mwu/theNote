import type { Letter } from '@/domain/types';

/** A plain date. Never "3 days ago": how long something has been lying there is nobody's business. */
export function letterDate(iso: string, now = new Date()): string {
  const date = new Date(iso);
  const sameYear = date.getFullYear() === now.getFullYear();
  return date.toLocaleDateString('en-US', { month: 'long', day: 'numeric', ...(sameYear ? {} : { year: 'numeric' }) });
}

/** The line above the name. */
export function letterCaption({ kind, mine }: Pick<Letter, 'kind' | 'mine'>): string {
  if (kind === 'note') return mine ? 'A note to' : 'A note from';
  return mine ? 'A question for' : 'A question from';
}

/** Received and still sealed: nothing of its text may be shown yet. */
export const isSealed = (letter: Pick<Letter, 'mine' | 'opened_at'>) => !letter.mine && letter.opened_at === null;

/** Said when words come back from the outbox after a try that ended without an answer. */
export const mayHaveArrived = (name: string) =>
  `It’s a draft again, but ${name} may already have it. An earlier try to send it ended without a reply.`;
