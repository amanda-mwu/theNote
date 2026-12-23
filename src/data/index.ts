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
 * Reading (live, from the encrypted local database, always the open account):
 *   useAccount, usePreferences, usePerson(userId), useAge, useSyncStatus
 *   useMailbox(filters), useQuestions(tab), useArchive(query, filters): `{ items, hasMore, loadMore }`
 *   useLetter(id), useLetterCounts, useNewStamp, useDrafts, useDraft(id), useOutbox, useReminder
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
  personName, useAccount, useAge, useAppStart, useArchive, useDraft, useDrafts, useLetter, useLetterCounts,
  useMailbox, useNewStamp, useOutbox, usePerson, usePreferences, useQuestions, useReminder, useSession, useSyncStatus,
  type LetterList, type QuestionTab,
} from '@/state/hooks';
export type { SessionState, SessionView } from '@/state/runtime';
export type { Enrollment, NewProfile, Redeemed } from './api';
export { RESEND_SECONDS } from './auth';
export { config } from './config';
export { draftSlot, type Draft, type DraftContent } from './drafts';
export type { LetterFilters, LocalLetter, SearchHit } from './letters';
export type { CancelResult, OutboxItem, OutboxStatus, SendResult } from './outbox';
export { PRACTICE_PERSON, practiceAnswer, practiceLetter } from './practice';
export type { SendAnswerInput, SendLetterInput, SyncStatus } from './scope';
export { matchRanges, searchTerms, type Range } from './search';
export { errorCode } from './serverErrors';
export type { ReminderSetting } from './settings';
