import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { Platform } from 'react-native';

import { SESSION_KEY } from './auth';
import type { KeyValue } from './secureStore';

const TIMEOUT_MS = 20_000;

/**
 * A request without an answer after 20 seconds counts as "no connection". No reply may be kept on the phone outside the encrypted database:
 * the header stops Android, `plugins/no-reply-cache.js` the iPhone. (The browser preview would need the server's consent for the header.)
 */
const fetchWithTimeout: typeof fetch = async (input, init) => {
  const abort = new AbortController();
  const cancel = () => abort.abort();
  const timer = setTimeout(cancel, TIMEOUT_MS);
  init?.signal?.addEventListener('abort', cancel);
  const headers = new Headers(init?.headers);
  if (Platform.OS !== 'web') headers.set('cache-control', 'no-store');
  try {
    return await fetch(input, { ...init, headers, signal: abort.signal });
  } finally {
    clearTimeout(timer);
    init?.signal?.removeEventListener('abort', cancel);
  }
};

/** `temporary` makes a client of its own, whose session is only in memory. */
export type AppClient = SupabaseClient & { temporary: () => SupabaseClient };

/** Uses the publishable key only. The session goes to the given (secure) storage. */
export function createSupabase(url: string, key: string, storage: KeyValue): AppClient {
  const temporary = () =>
    createClient(url, key, {
      auth: { storageKey: `${SESSION_KEY}.temporary`, persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      global: { fetch: fetchWithTimeout },
    });
  const client = createClient(url, key, {
    auth: {
      storageKey: SESSION_KEY,
      storage: {
        getItem: (name) => storage.get(name),
        setItem: (name, value) => storage.set(name, value),
        removeItem: (name) => storage.remove(name),
      },
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: false,
    },
    global: { fetch: fetchWithTimeout },
  });
  return Object.assign(client, { temporary });
}
