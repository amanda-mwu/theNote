import type { Api, NewProfile } from '@/data/api';
import type { EmailChange, Recovery } from '@/data/auth';
import type { DraftContent } from '@/data/drafts';
import { hushedPeople } from '@/data/letters';
import type { SendAnswerInput, SendLetterInput } from '@/data/scope';
import { ageBand } from '@/domain/age';
import { writeSetting, type ReminderSetting } from '@/data/settings';
import type { AvatarId, MailboxColorId } from '@/domain/catalog';
import { AppError } from '@/domain/errors';
import { TERMS_VERSION } from '@/domain/limits';
import { mailboxGo } from '@/domain/mailbox';
import { cleanEmail } from '@/domain/text';
import type { ConnectionPrefs, LetterStatePatch, Preferences, ReportInput } from '@/domain/types';

import { app } from './app';

/** Server changes that also change the account snapshot: resolves once the new state is shown. */
async function change<T>(task: (api: Api) => Promise<T>): Promise<T> {
  const runtime = app();
  const result = await runtime.call(task);
  const { scope } = runtime.store.getState();
  // The change itself worked; a failed refresh is repeated by the next sync.
  await scope?.pullAccount().catch(() => undefined);
  void scope?.sync({ fresh: true });
  return result;
}

const read = <T>(task: (api: Api) => Promise<T>): Promise<T> => app().call(task);

/** Everything a screen can do. All of them reject with `AppError`; show `ERROR_TEXT[error.code]`. */
export const actions = {
  // ---- Before and while signing in ----

  /**
   * First question of a new account. Answers with the band that counts, `too_young`, or null for a
   * month that does not exist. An answer under 13 cannot be changed on this device.
   */
  async answerAge(birthMonth: string) {
    const runtime = app();
    const band = await runtime.ageGate.answer(birthMonth);
    if (band) runtime.store.setState({ age: { band, birthMonth } });
    return band;
  },
  /** Sends a code to a new address. Needs `answerAge` first. Says nothing about the address. */
  async requestSignUpCode(email: string): Promise<void> {
    const runtime = app();
    const band = (await runtime.ageGate.locked()) ?? runtime.store.getState().age.band;
    if (band === null || band === 'too_young') throw new AppError('age_ineligible');
    await runtime.auth.requestCode(email, { purpose: 'signUp', ageBand: band });
  },
  /** Sends a code to an existing account. Shows the same result when there is none. */
  requestSignInCode: (email: string) => app().auth.requestCode(email, { purpose: 'signIn' }),
  /** Resolves when the next screen is known (`useSession`). */
  async submitCode(email: string, code: string): Promise<void> {
    const runtime = app();
    await runtime.signedIn(await runtime.auth.verifyCode(email, code));
  },
  /** For `reauth_required`: sends a code to the person's own address; finish with `submitCode`. */
  async requestConfirmationCode(): Promise<string> {
    const runtime = app();
    // From the session: the address may have been changed on another phone since this one showed it.
    const email = (await runtime.auth.current())?.email;
    if (!email) throw new AppError('not_signed_in');
    await runtime.auth.requestCode(email, { purpose: 'signIn' });
    return email;
  },
  /**
   * Mails one code to the address in use and one to the new address. Ends the same way when the new one belongs to
   * somebody (then no mail comes). Asking again replaces both codes. `rate_limited`: too soon after the last ones.
   */
  requestEmailChange: (newEmail: string) => app().auth.requestEmailChange(newEmail),
  /**
   * Nothing changes until both codes are right; `wrong_code` says that at least one is not. A code that was right may
   * be entered again. If the app was closed in between, ask for new codes. Letters and drafts on this phone stay.
   * All other devices are signed out; with `othersSignedOut: false` that failed, so point to Settings, Devices.
   */
  async confirmEmailChange(change: EmailChange): Promise<{ othersSignedOut: boolean }> {
    const runtime = app();
    const { user, othersSignedOut } = await runtime.auth.confirmEmailChange(change);
    // Somebody may have signed out while the other devices were being told.
    if ((await runtime.auth.current())?.id === user.id) await runtime.signedIn(user);
    return { othersSignedOut };
  },
  /** Signed out, mailbox gone. Ends the same way whether the recovery code is right or not; `invalid_code`: it is not a complete one. */
  requestRecovery: (recoveryCode: string, newEmail: string) => app().auth.requestRecovery(recoveryCode, newEmail),
  /**
   * Moves the account to the new address; nobody is signed in yet. Then the ordinary way with the second code that was mailed, or with
   * `requestSignInCode` when `codeSent` is false. `moved: 'unknown'`: an answer was lost, so claim nothing and offer `requestSignInCode`;
   * starting again is safe. After a temporary error the same call goes on; `profile_exists` may mean it had worked.
   */
  finishRecovery: (recovery: Recovery) => app().auth.finishRecovery(recovery),
  /** Deletes this device's copy, drafts and unsent letters included. Warn if `useOutbox` has items. */
  signOut: () => app().leave(),
  /** Ask the server again what this account may do ("try again", "my parent agreed"). */
  refreshSession: () => app().refresh(),

  // ---- Account ----

  /**
   * A 12-year-old also passes the `enrollment_id` of the guardian they agreed to (`useSession().enrollments`) and
   * that guardian's pairing code. `wrong_code`: ask again; after five tries the guardian has to make a new one.
   */
  async createProfile(input: NewProfile): Promise<void> {
    const runtime = app();
    const band = await runtime.ageGate.answer(input.birthMonth);
    if (band === null) throw new AppError('invalid_input');
    if (band === 'too_young') throw new AppError('age_ineligible');
    // A first answer of 12 stands, even if an older birth month is given now.
    if (band !== ageBand(input.birthMonth)) throw new AppError('guardian_required');
    await runtime.call((api) => api.createProfile({ ...input, termsVersion: TERMS_VERSION }));
    await runtime.refresh();
  },
  /** While `consentRequired`: the person agrees to one of `useSession().enrollments`, with that guardian's pairing code. */
  async acceptGuardian(enrollmentId: string, pairingCode: string): Promise<void> {
    await read((api) => api.acceptGuardian(enrollmentId, pairingCode));
    await app().refresh();
  },
  async discardSignup(): Promise<void> {
    await read((api) => api.discardSignup());
    await app().leave();
  },
  acceptTerms: () => change((api) => api.acceptTerms(TERMS_VERSION)),
  updateProfile: (displayName: string, avatar: AvatarId) => change((api) => api.updateProfile(displayName, avatar)),
  rotateNoteId: () => change((api) => api.rotateNoteId()),
  setNoteIdLookup: (enabled: boolean) => change((api) => api.setNoteIdLookup(enabled)),
  listSessions: () => read((api) => api.listSessions()),
  revokeSession: (id: string) => read((api) => api.revokeSession(id)),
  revokeOtherSessions: () => read((api) => api.revokeOtherSessions()),
  /** The code is shown once and never stored here. It works after 7 days. Needs a fresh code from the email (`reauth_required`). */
  async createRecoveryCode() {
    const made = await read((api) => api.createRecoveryCode());
    // Not waited for: the code has to be on the screen as soon as it exists.
    void app().store.getState().scope?.pullAccount().catch(() => undefined);
    return made;
  },
  recoveryCodeStatus: () => read((api) => api.recoveryCodeStatus()),
  /** The working and the waiting one, at once. */
  removeRecoveryCode: () => change((api) => api.removeRecoveryCode()),
  /** "It wasn't me". The devices first, so that none of them makes another. After an error call it again. */
  disownRecoveryCode: () =>
    change(async (api) => {
      await api.revokeOtherSessions();
      await api.removeRecoveryCode();
    }),
  exportMyData: () => read((api) => api.exportMyData()),
  async deleteMyAccount(): Promise<void> {
    await read((api) => api.deleteMyAccount());
    await app().leave();
  },
  submitAppeal: (text: string) => read((api) => api.submitAppeal(text)),

  // ---- Work offline: applied here at once and sent when possible ----

  setPreferences: (patch: Partial<Preferences>) => app().scope().patch((outbox) => outbox.setPreferences(patch)),
  setConnectionPrefs: (connectionId: string, patch: Partial<ConnectionPrefs>) =>
    app().scope().patch((outbox) => outbox.setConnectionPrefs(connectionId, patch)),
  setLetterState: (letterId: string, patch: LetterStatePatch) =>
    app().scope().patch((outbox) => outbox.setLetterState(letterId, patch)),

  // ---- Letters ----

  /**
   * `sent` only when the server has the letter. Otherwise `waiting` (goes out by itself) or
   * `attention` (kept with its text in the outbox). A child without a connection gets `offline`
   * and keeps the draft. `itemId` of the last two is for retryOutboxItem and cancelOutboxItem.
   */
  sendLetter: (input: SendLetterInput) => app().scope().sendLetter(input),
  sendAnswer: (input: SendAnswerInput) => app().scope().sendAnswer(input),
  /** Letters written earlier to the same person go first. After reconnecting it uses the new connection. */
  retryOutboxItem: (id: string) => app().scope().retry(id),
  /**
   * Turns an unsent item back into a draft, or reports that it had been sent after all. With `maybeArrived`, say that
   * the other person may already have it.
   */
  cancelOutboxItem: (id: string) => app().scope().cancel(id),
  /** For a draft whose kind, and so its id, changes: the text is always in one of the two. */
  moveDraft: (from: string, to: string, content: DraftContent) => app().scope().moveDraft(from, to, content),
  deleteDraft: (id: string) => app().scope().deleteDraft(id),
  /** Pull to refresh. The outcome is in `useSyncStatus`. */
  sync: () => app().scope().sync(),

  // ---- People ----

  requestByNoteId: (noteId: string) => change((api) => api.requestByNoteId(noteId.trim().toUpperCase())),
  createInvitation: () => change((api) => api.createInvitation()),
  revokeInvitation: (id: string) => change((api) => api.revokeInvitation(id)),
  /**
   * `ok: false` with `otherIsAdult`: nothing was sent. Ask the young person whether they know this
   * adult, then call again with `adultConfirmed`. `ok` without a `requestId`: connected already.
   */
  redeemInvitation: (code: string, options?: { adultConfirmed?: boolean }) =>
    change((api) => api.redeemInvitation(code.toUpperCase().replace(/[^0-9A-Z]/g, ''), options)),
  /** `needs_guardian`: this child's own guardian still has to agree. False says nothing about the other person. */
  acceptRequest: (id: string) => change((api) => api.acceptRequest(id)),
  dismissNotice: (id: string) => change((api) => api.dismissNotice(id)),
  declineRequest: (id: string) => change((api) => api.declineRequest(id)),
  cancelRequest: (id: string) => change((api) => api.cancelRequest(id)),
  removeConnection: (id: string) => change((api) => api.removeConnection(id)),
  blockUser: (userId: string) => change((api) => api.blockUser(userId)),
  unblockUser: (userId: string) => change((api) => api.unblockUser(userId)),
  report: (input: ReportInput) => change((api) => api.report(input)),

  // ---- Family ----

  /** `noticeVersion`: the version of the notice for parents that was on screen. */
  consentStart: (noticeVersion: string) => read((api) => api.consentStart(noticeVersion)),
  consentTestApprove: (consentId: string) => read((api) => api.consentTestApprove(consentId)),
  consentStatus: (consentId: string) => read((api) => api.consentStatus(consentId)),
  childEnroll: (consentId: string, email: string, displayName: string) =>
    change((api) => api.childEnroll(consentId, cleanEmail(email), displayName)),
  /** The old code stops working. The new one is also in `children[].pairing_code` until the child has joined. */
  childNewPairingCode: (enrollmentId: string) => change((api) => api.childNewPairingCode(enrollmentId)),
  childSetSharing: (childId: string, enabled: boolean) => change((api) => api.childSetSharing(childId, enabled)),
  childDecideRequest: (requestId: string, approve: boolean) =>
    change((api) => api.childDecideRequest(requestId, approve)),
  childRemoveConnection: (childId: string, connectionId: string) =>
    change((api) => api.childRemoveConnection(childId, connectionId)),
  childCreateInvitation: (childId: string) => change((api) => api.childCreateInvitation(childId)),
  childRevokeConsent: (childId: string) => change((api) => api.childRevokeConsent(childId)),
  /** After consent was withdrawn: lets another guardian take over. This one can then no longer export or delete. */
  async childRelease(childId: string): Promise<void> {
    await change((api) => api.childRelease(childId));
    // A guardian who is suspended or locked has no open account; their children are in `useSession()`.
    if (!app().store.getState().scope) await app().refresh();
  },
  childExport: (childId: string) => read((api) => api.childExport(childId)),
  childDelete: (childId: string) => change((api) => api.childDelete(childId)),

  // ---- This device ----

  /** `denied` means the system does not allow notifications; the setting stays as it was. */
  setReminder: (reminder: ReminderSetting) => app().setReminder(reminder),
  /** Of the mailbox on the home screen. Only on this phone. */
  async setMailboxColor(color: MailboxColorId): Promise<void> {
    const scope = app().scope();
    await writeSetting(scope.db, 'mailboxColor', color);
    scope.changed('settings');
  },
  /** Where a tap on the mailbox leads now, whatever the home screen still shows. */
  async mailboxGo() {
    const { scope, account } = app().store.getState();
    if (!scope || !account) throw new AppError('not_signed_in');
    return mailboxGo(await scope.unopened(hushedPeople(account)));
  },
} as const;
