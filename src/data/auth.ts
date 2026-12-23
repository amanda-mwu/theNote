import type { SupabaseClient } from '@supabase/supabase-js';

import { AppError, type ErrorCode } from '@/domain/errors';
import { EMAIL_CODE_LENGTH } from '@/domain/limits';
import { cleanEmail, isEmail, sameEmail } from '@/domain/text';
import type { AgeBand } from '@/domain/types';

import type { Rpc } from './api';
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
  /** Asks for a new access token; false when the server refuses the session. */
  refresh(): Promise<boolean>;
  /** Ends the session on this device even without a connection, and on the server when possible. */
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

export interface AuthOptions {
  reviewEmail?: string;
  /** A fresh token for one request; rejects with `check_failed`. Leave out when Auth asks for none. */
  captcha?: () => Promise<string>;
}

export function createAuth(client: SupabaseClient, storage: KeyValue, { reviewEmail = '', captcha }: AuthOptions = {}): AuthPort {
  const { auth } = client;
  const check = async () => (captcha ? { captchaToken: await captcha() } : {});
  // Store reviewers cannot read our mail. For this one address the "code" is the account's password.
  const isReviewer = (email: string) => reviewEmail !== '' && sameEmail(email, reviewEmail);

  /** Also ends the session that this device had before the change. */
  async function emailChanged(user: AuthUser): Promise<EmailChanged> {
    const signOutOthers = async () => !(await auth.signOut({ scope: 'others' })).error;
    return { user, othersSignedOut: (await signOutOthers()) || (await signOutOthers()) };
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
      const token = await check();
      const { error } = await auth.signInWithOtp({
        email,
        options:
          request.purpose === 'signUp'
            ? { shouldCreateUser: true, data: { age_band: request.ageBand }, ...token }
            : { shouldCreateUser: false, ...token },
      });
      const code = error && codeRequestError(error);
      if (code) throw new AppError(code);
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
      // Always both: the server takes each code once, and an earlier try may have used up one of them.
      for (const [address, token] of codes) {
        const { data, error } = await auth.verifyOtp({ email: address, token, type: 'email_change' });
        if (data.session) return emailChanged({ id: data.session.user.id, email });
        if (error && (problem === null || problem === 'wrong_code')) problem = codeVerifyError(error);
      }
      if (problem === 'wrong_code') {
        const { data } = await auth.refreshSession();
        if (data.session?.user.email === email) return emailChanged({ id: data.session.user.id, email });
      }
      throw new AppError(problem ?? 'unknown');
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
      const before = await storage.get(SESSION_KEY).catch(() => null);
      // Removes the session here first and then tells the server, which may take a while.
      await auth.signOut({ scope: 'local' }).catch(() => undefined);
      // In case that failed. Someone else may have signed in meanwhile; leave their session alone.
      if (before !== null && (await storage.get(SESSION_KEY)) === before) await storage.remove(SESSION_KEY);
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
      const reply = await client.rpc(name, args).setHeader('Authorization', `Bearer ${data.session.access_token}`);
      if (reply.error) throw new AppError(toErrorCode(reply.error, reply.status));
      return reply.data;
    },
  };
}
