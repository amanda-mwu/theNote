import { AppError } from '@/domain/errors';
import { LIMITS, type LetterKind } from '@/domain/limits';
import { checkText, cleanText, letterLimit } from '@/domain/text';
import type { Letter, LetterStyle } from '@/domain/types';

export const PRACTICE_PERSON = 'practice';

/**
 * "Try it out" letters. This file must not import the outbox, the drafts or the server functions:
 * a practice letter exists only in the memory of the screen showing it.
 */
export function practiceLetter(kind: LetterKind, body: string, style: LetterStyle, now = new Date()): Letter {
  const problem = checkText(body, letterLimit(kind));
  if (problem) throw new AppError(problem);
  return {
    id: `${PRACTICE_PERSON}-${now.getTime()}`,
    kind,
    mine: true,
    other_id: PRACTICE_PERSON,
    body: cleanText(body),
    ...style,
    sent_at: now.toISOString(),
    answer: null,
    opened_at: null,
    favorite: false,
    archived: false,
    later: false,
  };
}

export function practiceAnswer(letter: Letter, body: string, now = new Date()): Letter {
  const problem = checkText(body, LIMITS.answer);
  if (problem) throw new AppError(problem);
  return {
    ...letter,
    answer: { body: cleanText(body), stationery: letter.stationery, answered_at: now.toISOString() },
  };
}
