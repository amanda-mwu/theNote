import { createClient, type SupabaseClient } from '@supabase/supabase-js';

import { SESSION_KEY, sameSession } from './auth';
import { Mutex } from './mutex';
import type { KeyValue } from './secureStore';

const TIMEOUT_MS = 20_000;

/** What the sign-in service says when a session is really over. `invalid_grant` is its older wording, `validation_failed` a token that is none. */
const SESSION_OVER = [
  'refresh_token_not_found', 'refresh_token_already_used', 'session_not_found', 'session_expired', 'user_banned', 'user_not_found', 'invalid_grant',
  'validation_failed',
];

/**
 * The library ends the session after nearly every refused renewal, and the app deletes drafts and unsent letters with it. But "too many requests",
 * or a page from something on the way to the server, is no word about the session. As 503 it is tried again later.
 */
async function refusal(reply: Response): Promise<Response> {
  if (reply.status < 400 || reply.status >= 500) return reply;
  const said = await reply.clone().json().catch(() => null) as { code?: unknown; error_code?: unknown; error?: unknown } | null;
  return [said?.code, said?.error_code, said?.error].some((code) => SESSION_OVER.includes(code as string)) ? reply : new Response(null, { status: 503 });
}
const isRenewal = (input: Parameters<typeof fetch>[0]) =>
  /\/auth\/v1\/token\?grant_type=refresh_token$/.test(typeof input === 'string' ? input : 'url' in input ? input.url : input.href);

/**
 * A request without an answer after 20 seconds counts as "no connection". No reply may be kept on the phone outside the encrypted database:
 * the header stops Android, `plugins/no-reply-cache.js` the iPhone. (The browser preview would need the server's consent for the header.)
 * Cookies are neither sent nor kept: the app signs in with its token alone.
 */
const fetchWithTimeout: typeof fetch = async (input, init) => {
  const abort = new AbortController();
  const cancel = () => abort.abort();
  const timer = setTimeout(cancel, TIMEOUT_MS);
  init?.signal?.addEventListener('abort', cancel);
  const headers = new Headers(init?.headers);
  if (typeof document === 'undefined') headers.set('cache-control', 'no-store');
  try {
    const reply = await fetch(input, { ...init, headers, credentials: 'omit', signal: abort.signal });
    return isRenewal(input) ? await refusal(reply) : reply;
  } finally {
    clearTimeout(timer);
    init?.signal?.removeEventListener('abort', cancel);
  }
};

/** `temporary` makes a client of its own, whose session is only in memory. `stored` is held while the session on the phone is replaced or deleted. */
export type AppClient = SupabaseClient & { temporary: () => SupabaseClient; stored: Mutex };

/** Uses the publishable key only. The session goes to the given (secure) storage. */
export function createSupabase(url: string, key: string, storage: KeyValue): AppClient {
  const temporary = () =>
    createClient(url, key, {
      auth: { storageKey: `${SESSION_KEY}.temporary`, persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      global: { fetch: fetchWithTimeout },
    });
  const stored = new Mutex();
  const client = createClient(url, key, {
    auth: {
      storageKey: SESSION_KEY,
      storage: {
        getItem: (name) => storage.get(name),
        // The library may only renew what is there. Some of its answers come after signing out, and must not bring anybody back;
        // `auth.ts` stores a new sign-in itself.
        setItem: (name, value) => stored.run(async () => {
          if (name !== SESSION_KEY || sameSession(await storage.get(name), value)) await storage.set(name, value);
        }),
        removeItem: (name) => storage.remove(name),
      },
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: false,
    },
    global: { fetch: fetchWithTimeout },
  });
  return Object.assign(client, { temporary, stored });
}
