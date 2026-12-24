import { createClient, type SupabaseClient } from '@supabase/supabase-js';

import { SESSION_KEY } from './auth';
import type { KeyValue } from './secureStore';

const TIMEOUT_MS = 20_000;

/** A request without an answer after 20 seconds counts as "no connection". */
const fetchWithTimeout: typeof fetch = async (input, init) => {
  const abort = new AbortController();
  const cancel = () => abort.abort();
  const timer = setTimeout(cancel, TIMEOUT_MS);
  init?.signal?.addEventListener('abort', cancel);
  try {
    return await fetch(input, { ...init, signal: abort.signal });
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
