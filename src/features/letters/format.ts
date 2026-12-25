import type { Letter } from '@/domain/types';

/** A plain date. Never "3 days ago": how long something has been lying there is nobody's business. */
export function letterDate(iso: string, now = new Date()): string {
  const date = new Date(iso);
  const sameYear = date.getFullYear() === now.getFullYear();
  return date.toLocaleDateString('en-US', { month: 'long', day: 'numeric', ...(sameYear ? {} : { year: 'numeric' }) });
}

/** A calendar month, `2026-03`. */
export type Month = `${number}-${number}`;
export const monthOf = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}` as Month;
export const monthParts = (month: Month) => month.split('-').map(Number) as [year: number, month: number];
export function monthName(month: Month): string {
  const [year, number] = monthParts(month);
  return new Date(year, number - 1, 1).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
}

/** The line above the name. */
export function letterCaption({ kind, mine }: Pick<Letter, 'kind' | 'mine'>): string {
  if (kind === 'note') return mine ? 'A note to' : 'A note from';
  return mine ? 'A question for' : 'A question from';
}

/** The small line above the words of a letter. */
export const letterOpening = (kind: Letter['kind'], from: string, to: string) => (kind === 'question' ? `${from} asks` : `Dear ${to}`);

/** The page a letter leaves when it is put away. A note one sent stays under Sent all the same. */
const placeOf = ({ kind, mine }: Pick<Letter, 'kind' | 'mine'>) => (kind === 'question' ? 'Questions' : mine ? null : 'Notes');
/** What putting a letter away does. */
export function putAwayHint(letter: Pick<Letter, 'kind' | 'mine' | 'opened_at' | 'answer' | 'later'>): string {
  if (isAnswerSealed(letter)) return 'It goes to the Archive, and stays under Questions until you open the answer';
  if (letter.kind === 'question' && !letter.mine && !letter.answer && letter.later) return 'It goes to the Archive, and stays under “Kept for later”';
  const place = placeOf(letter);
  return place ? `It leaves ${place} and stays in the Archive` : 'You’ll find it in the Archive and under Sent';
}
export function backAgain(letter: Pick<Letter, 'kind' | 'mine'>): string {
  const place = placeOf(letter);
  return place ? `It’s back in ${place}.` : 'It’s not put away any more.';
}

/** Received and still sealed: nothing of its text may be shown yet. */
export const isSealed = (letter: Pick<Letter, 'mine' | 'opened_at'>) => !letter.mine && letter.opened_at === null;

/** An answer to the reader's own question that they have not opened: its words stay hidden. */
export const isAnswerSealed = (letter: Pick<Letter, 'mine' | 'opened_at' | 'answer'>) => letter.mine && letter.answer !== null && letter.opened_at === null;

/** Answers travel in a plain envelope; only their paper is chosen. */
export const ANSWER_ENVELOPE = { envelope: 'classic', seal: 'flower' } as const;

/** Said when words come back from the outbox after a try that ended without an answer. */
export const mayHaveArrived = (name: string) =>
  `It’s a draft again, but ${name} may already have it. An earlier try to send it ended without a reply.`;
