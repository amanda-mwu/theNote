/**
 * Everything screens need from the data layer. Import from `@/data`, not from the files behind it.
 *
 * Root layout: `useAppStart()` once, then choose a screen group from `useSession().state`:
 *   loading          splash; with `error` show a message and `actions.refreshSession`
 *   signedOut        answerAge → requestSignUpCode, or requestSignInCode; then submitCode
 *   needsProfile     createProfile (signed in, no profile yet)
 *   childEnrolled    the same; the person first agrees to one of `enrollments`, then createProfile with its id
 *   consentRequired  a parent has to agree, or acceptGuardian for one of `enrollments`; childRelease for `children`;
 *                    nothing is stored here
 *   suspended        submitAppeal, exportMyData, deleteMyAccount, and childRelease for `children`
 *   ready            everything else; with `needsTerms` show the new terms first (acceptTerms)
 *
 * With `updateNeeded` (in any state after signing in) ask for an update from the store. While `ready` the letters on this
 * phone can still be read; `actions.refreshSession` asks the server again.
 *
 * Reading (live, from the encrypted local database, always the open account):
 *   useAccount, usePreferences, usePerson(userId), useAge, useSyncStatus
 *   useNotes(people), useQuestions(tab, hushed), useArchive(query, filters): `{ items, hasMore, loadMore }`
 *     useNotes: sealed ones first (`hit.top`), and `regroup` when Notes is entered again
 *   useUnopened(exceptPeople): whether a note, a question or an answer is unopened, never how many
 *   useLetter(id), useDrafts, useDraft(id), useOutbox, useReminder, useMailboxColor
 *
 * Doing: `actions.*`. They reject with `AppError`; show `ERROR_TEXT[error.code]`.
 *   Works offline: setLetterState, setPreferences, setConnectionPrefs, sendLetter, sendAnswer.
 *   A letter is sent only when the result is `sent`. `waiting` goes out by itself; `attention` stays
 *   in `useOutbox` with its text: retryOutboxItem, or cancelOutboxItem to edit it as a draft.
 *   People under 13 cannot queue letters: without a connection they get `offline` and keep the draft.
 *
 * Trying things out: `practiceLetter` and `practiceAnswer` are never stored or sent.
 */
export { actions } from '@/state/actions';
export { CaptchaGate } from '@/state/CaptchaGate';
export {
  personName, useAccount, useAge, useAppStart, useArchive, useDraft, useDrafts, useLetter, useMailboxColor, useNotes,
  useOutbox, usePerson, usePreferences, useQuestions, useReminder, useSession, useSyncStatus, useUnopened,
  type LetterList, type GroupedList, type QuestionTab,
} from '@/state/hooks';
export type { SessionState } from '@/state/runtime';
export type { Enrollment } from './api';
export { RESEND_SECONDS } from './auth';
export { config } from './config';
export { draftSlot, type Draft, type DraftContent } from './drafts';
export { hushedPeople, type LetterFilters, type LocalLetter, type SearchHit } from './letters';
export { keychain } from './platform/keychain';
export { canPinMailbox, pinMailbox } from './platform/mailbox';
export type { OutboxItem, SendResult } from './outbox';
export { practiceAnswer, practiceLetter } from './practice';
export { REMINDER_TEXT } from './reminders';
export { matchRanges, searchTerms, type Range } from './search';
export { errorCode } from './serverErrors';
