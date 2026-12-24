import type { Session, SupabaseClient } from '@supabase/supabase-js';

import { CODE_ALPHABET, RECOVERY_CODE_LENGTH } from '@/domain/catalog';
import { AppError, isTemporary, type ErrorCode } from '@/domain/errors';
import { EMAIL_CODE_LENGTH } from '@/domain/limits';
import { cleanEmail, isEmail, sameEmail } from '@/domain/text';
import type { AgeBand } from '@/domain/types';

import type { Rpc } from './api';
import type { AppClient } from './client';
import { Mutex } from './mutex';
import type { KeyValue } from './secureStore';
import { toErrorCode } from './serverErrors';

export interface AuthUser { id: string; email: string }

/** Signing up needs an age band; signing in never creates an account. */
export type CodeRequest = { purpose: 'signIn' } | { purpose: 'signUp'; ageBand: AgeBand };

/** The codes that were mailed to the address in use and to the new one. */
export interface EmailChange { newEmail: string; oldCode: string; newCode: string }

export interface EmailChanged {
  user: AuthUser;
  /** False: the address is changed, but other devices may still be signed in. */
  othersSignedOut: boolean;
}

/** The code from the person's own keeping and the one that was mailed to the new address. */
export interface Recovery { recoveryCode: string; newEmail: string; mailedCode: string }

/**
 * `codeSent` false: ask for the sign-in code with `requestCode`. `moved: 'unknown'`: an answer was lost and the server cannot say any more
 * whether it was "done" or a refusal. Claim nothing; `requestCode` for the new address brings a mail only if the account is there.
 */
export type Recovered = { moved: true; codeSent: boolean } | { moved: 'unknown' };

export interface AuthPort {
  /** Who is signed in according to this device. Needs no network and does not refresh. */
  current(): Promise<AuthUser | null>;
  /** Called with a user after signing in and with null when the session has ended. */
  subscribe(listener: (user: AuthUser | null) => void): () => void;
  /**
   * Asks for a code. Succeeds in the same way whether the address has an account, has none, or may
   * not create one; only a message to that address tells the difference.
   */
  requestCode(email: string, request: CodeRequest): Promise<void>;
  verifyCode(email: string, code: string): Promise<AuthUser>;
  /** Mails a code to the address in use and one to the new address. Succeeds in the same way when the new one is taken. */
  requestEmailChange(newEmail: string): Promise<void>;
  /** Nothing changes until both codes are right. Then this device stays signed in and all others are signed out. */
  confirmEmailChange(change: EmailChange): Promise<EmailChanged>;
  /**
   * For somebody whose mailbox is gone, signed out. Mails a code to the new address if the recovery code is right, and
   * succeeds in the same way if it is not. `invalid_code` only when it cannot be a recovery code at all.
   */
  requestRecovery(recoveryCode: string, newEmail: string): Promise<void>;
  /**
   * Moves the account to the new address and signs out every device. Nobody is signed in afterwards: a second code is on its way
   * to the new address, for `verifyCode`; see `Recovered` for the two cases without one.
   * After a temporary error the same call goes on where it stopped, and after `wrong_code` the mailed code can be typed again.
   * After any other error start again with `requestRecovery`.
   */
  finishRecovery(recovery: Recovery): Promise<Recovered>;
  /** Asks for a new access token; false when the server refuses the session. */
  refresh(): Promise<boolean>;
  /**
   * Takes the session off this device. Needs no connection and is quick, so call it first when an account is left: whatever is cut off
   * after that, the next launch finds nobody signed in. The server is told afterwards, when possible.
   */
  signOut(): Promise<void>;
  /** Keeps the token fresh only while the app is in use. */
  setActive(active: boolean): void;
  /** Server calls that only ever run as this user. */
  rpcFor(userId: string): Rpc;
}

export const SESSION_KEY = 'thenote.session';

/** Seconds to wait before offering "send a new code". The server enforces a similar pause. */
export const RESEND_SECONDS = 60;

interface AuthFailure { status?: number; name?: string; code?: string }

const isOffline = (error: AuthFailure) =>
  error.status === 0 || (error.name === 'AuthRetryableFetchError' && !error.status);
const isRefusal = (error: AuthFailure) =>
  error.status !== undefined && error.status >= 400 && error.status < 500 && error.status !== 429;

/** Null means "carry on as if a code was sent": the refusal would say something about the address. */
export function codeRequestError(error: AuthFailure): ErrorCode | null {
  if (isOffline(error)) return 'offline';
  if (error.code === 'validation_failed' || error.code === 'email_address_invalid') return 'invalid_input';
  if (error.code === 'captcha_failed') return 'check_failed';
  // This pause is counted per address and only for addresses with an account.
  if (error.code === 'over_email_send_rate_limit') return null;
  if (error.status === 429) return 'rate_limited';
  return isRefusal(error) ? null : 'unknown';
}

/** Wrong, expired, unknown address, blocked address: one answer for all of them. */
export function codeVerifyError(error: AuthFailure): ErrorCode {
  if (isOffline(error)) return 'offline';
  if (error.status === 429) return 'rate_limited';
  if (error.code === 'captcha_failed') return 'check_failed';
  return isRefusal(error) ? 'wrong_code' : 'unknown';
}

/** The person is signed in and asks about their own account, so only a taken address is kept quiet. */
function emailChangeError(error: AuthFailure): ErrorCode | null {
  if (error.code === 'email_exists' || error.code === 'user_already_exists') return null;
  if (isOffline(error)) return 'offline';
  if (error.status === 429) return 'rate_limited';
  if (error.code === 'validation_failed' || error.code === 'email_address_invalid') return 'invalid_input';
  if (error.name === 'AuthSessionMissingError' || error.status === 401 || error.status === 403) return 'not_signed_in';
  return 'unknown';
}

const MAILED_CODE = new RegExp(`^\\d{${EMAIL_CODE_LENGTH}}$`);
/** The digits of a code from a mail; people type them with spaces. */
function mailedCode(typed: string): string {
  const digits = typed.replace(/\s/g, '');
  if (!MAILED_CODE.test(digits)) throw new AppError('wrong_code');
  return digits;
}

const RECOVERY_CODE = new RegExp(`^[${CODE_ALPHABET}]{${RECOVERY_CODE_LENGTH}}$`);
/** People copy it from paper, in groups and in small letters. */
function recoveryCodeOf(typed: string): string {
  const code = typed.toUpperCase().replace(/[^0-9A-Z]/g, '');
  if (!RECOVERY_CODE.test(code)) throw new AppError('invalid_code');
  return code;
}

const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
/** For two seconds after an account has moved, the server refuses everything about it that comes from the auth service. */
const MOVED_PAUSE_MS = 2_500;

/** Two calls waited for each other and the database undid this one completely (40P01), so the same call again is safe. */
async function unlessUndone<T extends { error: { code?: string } | null }>(call: () => PromiseLike<T>): Promise<T> {
  for (let repeats = 0; ; repeats++) {
    const reply = await call();
    if (reply.error?.code !== '40P01' || repeats === 2) return reply;
    await pause(50 + Math.random() * 200);
  }
}

export interface AuthOptions {
  reviewEmail?: string;
  /** A fresh token for one request; rejects with `check_failed`. Leave out when Auth asks for none. */
  captcha?: () => Promise<string>;
}

export function createAuth(client: AppClient, storage: KeyValue, { reviewEmail = '', captcha }: AuthOptions = {}): AuthPort {
  const { auth } = client;
  /** For replacing or deleting the stored session, so that nobody can sign out between the look and the write. */
  const stored = new Mutex();
  const check = async () => (captcha ? { captchaToken: await captcha() } : {});
  // Store reviewers cannot read our mail. For this one address the "code" is the account's password.
  const isReviewer = (email: string) => reviewEmail !== '' && sameEmail(email, reviewEmail);

  // The sign-up for the new address, in memory only: the app must never take it for an account that signed in.
  let recovering: { email: string; client: ReturnType<AppClient['temporary']>; verified: boolean; uncertain: boolean } | null = null;

  async function askForCode(email: string, options: object): Promise<void> {
    const token = await check();
    const { error } = await auth.signInWithOtp({ email, options: { ...options, ...token } });
    const code = error && codeRequestError(error);
    if (code) throw new AppError(code);
  }

  /** Also ends the session that this device had before the change. */
  async function emailChanged(user: AuthUser, from: SupabaseClient = client): Promise<EmailChanged> {
    const signOutOthers = async () => !(await from.auth.signOut({ scope: 'others' })).error;
    return { user, othersSignedOut: (await signOutOthers()) || (await signOutOthers()) };
  }

  /** The session after a change of address. An answer that comes after signing out must not sign anybody in again. */
  async function adopt(session: Session, userId: string, from: SupabaseClient): Promise<void> {
    const taken = await stored.run(async () => {
      if ((await current())?.id !== userId) return false;
      await storage.set(SESSION_KEY, JSON.stringify(session));
      return true;
    });
    if (taken) return;
    void from.auth.signOut({ scope: 'local' }).catch(() => undefined);
    throw new AppError('not_signed_in');
  }

  /** Tells the server about a session that is no longer on this device. In a client of its own: somebody else may be signed in by now. */
  async function revoke(raw: string): Promise<void> {
    const { access_token, refresh_token } = JSON.parse(raw) as Session;
    const old = client.temporary();
    const { error } = await old.auth.setSession({ access_token, refresh_token });
    if (!error) await old.auth.signOut({ scope: 'local' });
  }

  async function current(): Promise<AuthUser | null> {
    // Read directly: `getSession` reports "no session" when an expired token cannot be refreshed
    // offline, which must not look like being signed out.
    const raw = await storage.get(SESSION_KEY);
    if (!raw) return null;
    try {
      const { user } = JSON.parse(raw) as { user?: { id?: string; email?: string } };
      return user?.id ? { id: user.id, email: user.email ?? '' } : null;
    } catch {
      return null;
    }
  }

  return {
    current,

    subscribe(listener) {
      const { data } = auth.onAuthStateChange((event, session) => {
        if (event !== 'SIGNED_IN' && event !== 'SIGNED_OUT') return;
        const user = session?.user ? { id: session.user.id, email: session.user.email ?? '' } : null;
        // The client waits for its listeners, so never call back into it from here.
        setTimeout(() => listener(event === 'SIGNED_OUT' ? null : user), 0);
      });
      return () => data.subscription.unsubscribe();
    },

    async requestCode(address, request) {
      const email = cleanEmail(address);
      if (!isEmail(email)) throw new AppError('invalid_input');
      if (isReviewer(email)) return;
      await askForCode(email, request.purpose === 'signUp'
        ? { shouldCreateUser: true, data: { age_band: request.ageBand } }
        : { shouldCreateUser: false });
    },

    async verifyCode(address, typed) {
      const email = cleanEmail(address);
      const token = typed.trim();
      let result;
      if (isReviewer(email)) {
        const options = await check();
        // eslint-disable-next-line no-restricted-syntax -- the only password in the app
        result = await auth.signInWithPassword({ email, password: token, options });
      } else {
        result = await auth.verifyOtp({ email, token: mailedCode(token), type: 'email' });
      }
      if (result.error) throw new AppError(codeVerifyError(result.error));
      if (!result.data.user) throw new AppError('unknown');
      return { id: result.data.user.id, email: result.data.user.email ?? '' };
    },

    async requestEmailChange(address) {
      const email = cleanEmail(address);
      if (!isEmail(email)) throw new AppError('invalid_input');
      // eslint-disable-next-line no-restricted-syntax -- the address, not a password
      const { error } = await auth.updateUser({ email });
      const code = error && emailChangeError(error);
      if (code) throw new AppError(code);
    },

    async confirmEmailChange({ newEmail, oldCode, newCode }) {
      const before = await current();
      if (!before) throw new AppError('not_signed_in');
      const email = cleanEmail(newEmail);
      // An earlier try finished it, but the answer got lost.
      if (before.email === email) return emailChanged(before);
      const codes = [[before.email, mailedCode(oldCode)], [email, mailedCode(newCode)]] as const;
      let problem: ErrorCode | null = null;
      const own = client.temporary();
      // Always both: the server takes each code once, and an earlier try may have used up one of them.
      for (const [address, token] of codes) {
        const { data, error } = await own.auth.verifyOtp({ email: address, token, type: 'email_change' });
        if (data.session) {
          await adopt(data.session, before.id, own);
          return emailChanged({ id: before.id, email }, own);
        }
        if (error && (problem === null || problem === 'wrong_code')) problem = codeVerifyError(error);
      }
      if (problem === 'wrong_code') {
        const { data } = await auth.refreshSession();
        if (data.session?.user.email === email) return emailChanged({ id: data.session.user.id, email });
      }
      throw new AppError(problem ?? 'unknown');
    },

    async requestRecovery(typed, address) {
      const email = cleanEmail(address);
      if (!isEmail(email)) throw new AppError('invalid_input');
      const code = recoveryCodeOf(typed);
      recovering = null;
      await askForCode(email, { shouldCreateUser: true, data: { recovery_code: code } });
    },

    async finishRecovery({ recoveryCode, newEmail, mailedCode: typed }) {
      const email = cleanEmail(newEmail);
      const code = recoveryCodeOf(recoveryCode);
      if (recovering?.email !== email) recovering = { email, client: client.temporary(), verified: false, uncertain: false };
      const now = recovering;
      if (!now.verified) {
        const { error } = await now.client.auth.verifyOtp({ email, token: mailedCode(typed), type: 'email' });
        if (error) throw new AppError(codeVerifyError(error));
        now.verified = true;
      }
      const { error, status } = await unlessUndone(() => now.client.rpc('finish_recovery', { p_code: code }));
      const problem = error && toErrorCode(error, status);
      if (problem && isTemporary(problem)) {
        now.uncertain = true;
        throw new AppError(problem);
      }
      recovering = null;
      if (problem === 'not_signed_in' && now.uncertain) {
        // The sign-up ends with the recovery, but with most refusals too, so the lost answer may have been either.
        await pause(MOVED_PAUSE_MS);
        return { moved: 'unknown' };
      }
      if (problem) {
        // It may be a sign-in to an account that the address already has.
        await now.client.auth.signOut({ scope: 'local' }).catch(() => undefined);
        throw new AppError(problem);
      }
      await pause(MOVED_PAUSE_MS);
      return { moved: true, codeSent: await askForCode(email, { shouldCreateUser: false }).then(() => true, () => false) };
    },

    async refresh() {
      const { data, error } = await auth.refreshSession();
      if (data.session) return true;
      if (error && isOffline(error)) throw new AppError('offline');
      // Only a clear refusal ends the session; signing out deletes local data.
      if (error && isRefusal(error)) return false;
      throw new AppError('unknown');
    },

    async signOut() {
      // Not with the library's own sign-out: it may renew the token first, for half a minute, and then ends whatever session is there by then.
      const ended = await stored.run(async () => {
        const raw = await storage.get(SESSION_KEY).catch(() => null);
        // Also when nothing can be read: parts of it may be left. Twice, for a storage that was busy, and for a renewed token that the
        // library was just about to store: its write comes between the two.
        await storage.remove(SESSION_KEY).catch(() => undefined);
        await storage.remove(SESSION_KEY);
        return raw;
      });
      if (ended !== null) void revoke(ended).catch(() => undefined);
    },

    setActive(active) {
      void (active ? auth.startAutoRefresh() : auth.stopAutoRefresh());
    },

    rpcFor: (userId) => async (name, args) => {
      const { data, error: sessionError } = await auth.getSession();
      if (!data.session) {
        const stillSignedIn = (await current())?.id === userId;
        if (stillSignedIn && sessionError) throw new AppError(isOffline(sessionError) ? 'offline' : 'unknown');
        throw new AppError('not_signed_in');
      }
      // Work of a previous account must not run with the next account's token.
      if (data.session.user.id !== userId) throw new AppError('not_signed_in');
      const { access_token: token } = data.session;
      const reply = await unlessUndone(() => client.rpc(name, args).setHeader('Authorization', `Bearer ${token}`));
      if (reply.error) throw new AppError(toErrorCode(reply.error, reply.status));
      return reply.data;
    },
  };
}
