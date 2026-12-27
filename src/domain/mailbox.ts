import { MAILBOX_COLORS, type MailboxColorId } from './catalog';
import type { Preferences } from './types';

/** What waits unopened. Whether, never how many: `several` only says that it is more than one letter. */
export interface Unopened { notes: boolean; questions: boolean; answers: boolean; several: boolean }

export const NOTHING_UNOPENED: Unopened = { notes: false, questions: false, answers: false, several: false };

/** The pictures the mailbox on the home screen has. More than one of the same kind is one picture, however many there are. */
export type Mail =
  | 'empty' | 'note' | 'notes' | 'question' | 'questions' | 'answer' | 'answers'
  | 'note_question' | 'note_answer' | 'question_answer' | 'everything';

export function mailOf({ notes, questions, answers, several }: Unopened): Mail {
  if (notes && questions && answers) return 'everything';
  if (notes && questions) return 'note_question';
  if (notes && answers) return 'note_answer';
  if (questions && answers) return 'question_answer';
  if (notes) return several ? 'notes' : 'note';
  if (questions) return several ? 'questions' : 'question';
  if (answers) return several ? 'answers' : 'answer';
  return 'empty';
}

export const MAILBOX_LINE = { empty: 'A little space for you.', unopened: 'Something’s waiting for you.' } as const;

/** Said by a screen reader, in the words of the dots in the app. */
const INSIDE: Record<Mail, string> = {
  empty: 'nothing unopened inside',
  note: 'unopened note inside',
  notes: 'unopened notes inside',
  question: 'unopened question inside',
  questions: 'unopened questions inside',
  answer: 'unopened answer inside',
  answers: 'unopened answers inside',
  note_question: 'unopened note and question inside',
  note_answer: 'unopened note and answer inside',
  question_answer: 'unopened question and answer inside',
  everything: 'unopened note, question and answer inside',
};
export const mailboxLabel = (mail: Mail) => `Mailbox, ${INSIDE[mail]}`;

/**
 * Everything the widgets of the home screen get to know, as text (docs/WIDGET.md). It lies outside the encrypted database and anybody who looks
 * at the phone sees it, so it may never hold a number, a name, a time, an id or a word of a letter.
 */
export function mailboxRecord(unopened: Unopened, color: MailboxColorId, look: Preferences['theme']): string {
  const mail = mailOf(unopened);
  const line = mail === 'empty' ? MAILBOX_LINE.empty : MAILBOX_LINE.unopened;
  return JSON.stringify({ v: 1, mail, color, look, line, label: mailboxLabel(mail) });
}

export const MAILBOX_COLOR_DEFAULT: MailboxColorId = 'forest';
export const isMailboxColor = (value: unknown): value is MailboxColorId => MAILBOX_COLORS.some((c) => c.id === value);

export type MailboxGo = 'notes' | 'toAnswer' | 'answered';

/** Where a tap on the mailbox leads. Both kinds under Questions: to the first tab, where the dot beside "Answered" shows the way to the other. */
export function mailboxGo({ notes, questions, answers }: Unopened): MailboxGo {
  if (notes) return 'notes';
  if (questions) return 'toAnswer';
  return answers ? 'answered' : 'notes';
}
