import type { AvatarId, StationeryId } from '@/domain/catalog';
import type { LetterKind } from '@/domain/limits';
import type {
  Account, AccountState, Child, ConnectionPrefs, InvitationWithCode, Letter, LetterPage, LetterStatePatch, LetterStyle,
  Preferences, RecoveryWaiting, ReportInput, SessionInfo,
} from '@/domain/types';

/** Calls one server function for one account and throws `AppError` when it fails. */
export type Rpc = (name: string, args?: Record<string, unknown>) => Promise<unknown>;

export interface SendLetterArgs extends LetterStyle {
  id: string;
  kind: LetterKind;
  connectionId: string;
  body: string;
}
export interface SendAnswerArgs { letterId: string; body: string; stationery: StationeryId }
export type ConsentMode = 'test' | 'live' | 'unavailable';
export type ConsentStatus = 'pending' | 'granted' | 'declined' | 'revoked';
/** A guardian who entered this person's address. Nothing is linked until the person agrees. */
export interface Enrollment {
  enrollment_id: string;
  guardian_name: string;
  /** Verified address, partly hidden. Show it with the name, which can be made up. */
  guardian_email_hint: string;
  display_name: string;
}
export interface Redeemed {
  /** False: nothing was sent. The invitation is from an adult; ask, then call again with `adultConfirmed`. */
  ok: boolean;
  /** Null when nothing was sent, or when the two are connected already. */
  requestId: string | null;
  /** Only known to people under 18. */
  otherIsAdult: boolean | null;
}
export interface RecoveryCodes { working: { made_on: string } | null; waiting: RecoveryWaiting | null }

export interface MyStatus {
  state: AccountState;
  /** `1.2.3`. An app older than this has to be updated. */
  min_app_version?: string;
  enrollments?: Enrollment[];
  children?: Child[];
}
export interface NewProfile {
  displayName: string;
  avatar: AvatarId;
  birthMonth: string;
  /** The guardian a 12-year-old agreed to. */
  enrollmentId?: string;
  /** The six digits that guardian told them. Needed together with `enrollmentId`. */
  pairingCode?: string;
}

/** People type codes with spaces. */
const digits = (code: string) => code.replace(/\D/g, '');

/** One typed function per entry in docs/CONTRACT.md. */
export function createApi(rpc: Rpc) {
  const call = <T>(name: string, args?: Record<string, unknown>) => rpc(name, args) as Promise<T>;
  const act = async (name: string, args?: Record<string, unknown>) => void (await rpc(name, args));
  return {
    myStatus: () => call<MyStatus>('my_status'),
    createProfile: (p: NewProfile & { termsVersion: string }) =>
      call<Account>('create_profile', {
        p_display_name: p.displayName, p_avatar: p.avatar, p_birth_month: p.birthMonth, p_terms_version: p.termsVersion,
        p_enrollment_id: p.enrollmentId ?? null, ...(p.pairingCode ? { p_pairing_code: digits(p.pairingCode) } : {}),
      }),
    acceptGuardian: (enrollmentId: string, pairingCode: string) =>
      act('accept_guardian', { p_enrollment_id: enrollmentId, p_pairing_code: digits(pairingCode) }),
    discardSignup: () => act('discard_signup'),
    updateProfile: (displayName: string, avatar: AvatarId) =>
      act('update_profile', { p_display_name: displayName, p_avatar: avatar }),
    rotateNoteId: () => call<{ note_id: string }>('rotate_note_id'),
    setNoteIdLookup: (enabled: boolean) => act('set_note_id_lookup', { p_enabled: enabled }),
    setPreferences: (patch: Partial<Preferences>) => act('set_preferences', { p_patch: patch }),
    listSessions: () => call<SessionInfo[]>('list_sessions'),
    revokeSession: (id: string) => act('revoke_session', { p_session_id: id }),
    revokeOtherSessions: () => act('revoke_other_sessions'),
    /** For the mailbox on the home screen of an iPhone: can only ask what kind of mail is unopened, and ends with this session. `old`: one to delete. */
    createMailboxKey: (old: string | null) => call<{ key: string }>('create_mailbox_key', { p_old: old }),
    /** Shown once. Works 7 days later; replaces one that still waits. Needs a fresh sign-in code, as exportMyData does. */
    createRecoveryCode: () => call<RecoveryWaiting & { code: string }>('create_recovery_code'),
    /** `made_on` is a day (`2026-12-31`), `works_from` a moment. `account.recovery_waiting` keeps the newest one also after it began to work. */
    recoveryCodeStatus: () => call<RecoveryCodes>('recovery_code_status'),
    /** Ends the working and the waiting code, without a fresh sign-in code. Sync the account afterwards. */
    removeRecoveryCode: () => act('remove_recovery_code'),
    exportMyData: () => call<unknown>('export_my_data'),
    deleteMyAccount: () => act('delete_my_account'),

    syncAccount: () => call<Account>('sync_account'),
    syncLetters: (cursor: string | null, limit: number) =>
      call<LetterPage>('sync_letters', { p_cursor: cursor, p_limit: limit }),

    sendLetter: (p: SendLetterArgs) =>
      call<{ letter: Letter }>('send_letter', {
        p_id: p.id, p_kind: p.kind, p_connection_id: p.connectionId, p_body: p.body, p_stationery: p.stationery,
        p_envelope: p.envelope, p_stamp: p.stamp, p_seal: p.seal,
      }),
    sendAnswer: (p: SendAnswerArgs) =>
      call<{ letter: Letter }>('send_answer', { p_letter_id: p.letterId, p_body: p.body, p_stationery: p.stationery }),
    setLetterState: (letterId: string, patch: LetterStatePatch) =>
      act('set_letter_state', { p_letter_id: letterId, p_patch: patch }),

    requestByNoteId: (noteId: string) => act('request_by_note_id', { p_note_id: noteId }),
    createInvitation: () => call<InvitationWithCode>('create_invitation'),
    revokeInvitation: (id: string) => act('revoke_invitation', { p_id: id }),
    redeemInvitation: async (code: string, options: { adultConfirmed?: boolean } = {}): Promise<Redeemed> => {
      const reply = await call<{ ok: boolean; request_id: string | null; other_is_adult: boolean | null }>('redeem_invitation', {
        p_code: code, ...(options.adultConfirmed ? { p_adult_confirmed: true } : {}),
      });
      return { ok: reply.ok, requestId: reply.request_id, otherIsAdult: reply.other_is_adult };
    },
    acceptRequest: (id: string) => call<{ needs_guardian: boolean }>('accept_request', { p_id: id }),
    dismissNotice: (id: string) => act('dismiss_notice', { p_id: id }),
    declineRequest: (id: string) => act('decline_request', { p_id: id }),
    cancelRequest: (id: string) => act('cancel_request', { p_id: id }),
    removeConnection: (id: string) => act('remove_connection', { p_id: id }),
    setConnectionPrefs: (id: string, patch: Partial<ConnectionPrefs>) =>
      act('set_connection_prefs', { p_id: id, p_patch: patch }),
    blockUser: (userId: string) => act('block_user', { p_user_id: userId }),
    unblockUser: (userId: string) => act('unblock_user', { p_user_id: userId }),
    report: (p: ReportInput) =>
      call<{ id: string }>('report', {
        p_user_id: p.userId, p_letter_id: p.letterId, p_reason: p.reason, p_details: p.details,
      }),
    submitAppeal: (text: string) => act('submit_appeal', { p_text: text }),

    acceptTerms: (version: string) => act('accept_terms', { p_terms_version: version }),
    applyAgeSignal: (maxAge: number) => act('apply_age_signal', { p_max_age: maxAge }),

    consentStart: (noticeVersion: string) =>
      call<{ consent_id: string; mode: ConsentMode; url: string | null }>('consent_start', {
        p_notice_version: noticeVersion,
      }),
    consentTestApprove: (consentId: string) => act('consent_test_approve', { p_consent_id: consentId }),
    consentStatus: (consentId: string) => call<{ status: ConsentStatus }>('consent_status', { p_consent_id: consentId }),
    childEnroll: (consentId: string, email: string, displayName: string) =>
      // No code when consent is renewed for a child who joined before.
      call<{ enrollment_id: string; pairing_code: string | null }>('child_enroll', {
        p_consent_id: consentId, p_email: email, p_display_name: displayName,
      }),
    childNewPairingCode: (enrollmentId: string) =>
      call<{ pairing_code: string }>('child_new_pairing_code', { p_enrollment_id: enrollmentId }),
    childSetSharing: (childId: string, enabled: boolean) =>
      act('child_set_sharing', { p_child_id: childId, p_enabled: enabled }),
    childDecideRequest: (requestId: string, approve: boolean) =>
      act('child_decide_request', { p_request_id: requestId, p_approve: approve }),
    childRemoveConnection: (childId: string, connectionId: string) =>
      act('child_remove_connection', { p_child_id: childId, p_connection_id: connectionId }),
    childCreateInvitation: (childId: string) =>
      call<InvitationWithCode>('child_create_invitation', { p_child_id: childId }),
    childRevokeConsent: (childId: string) => act('child_revoke_consent', { p_child_id: childId }),
    childExport: (childId: string) => call<unknown>('child_export', { p_child_id: childId }),
    childRelease: (childId: string) => act('child_release', { p_child_id: childId }),
    childDelete: (childId: string) => act('child_delete', { p_child_id: childId }),
  };
}

export type Api = ReturnType<typeof createApi>;
