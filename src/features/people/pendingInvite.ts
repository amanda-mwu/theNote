import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import { create } from 'zustand';

import { keychain, useSession } from '@/data';

import { readInviteCode } from './codes';

const KEY = 'thenote.invitation';
/** Long enough to read an email and finish later the same day. The code itself lasts a week. */
const KEPT_FOR = 24 * 60 * 60 * 1000;

/**
 * An invitation opened before signing in. Phones close apps in the background, for example while someone
 * looks up the code in their email, so it is also kept in secure storage: a code is as good as a key.
 */
const usePending = create<{ code: string | null; until: number }>(() => ({ code: null, until: 0 }));
/** Also false when the clock was set back: then nobody knows how old it is. */
const isFresh = (until: number) => until > Date.now() && until - Date.now() <= KEPT_FOR;
export const usePendingInvite = () => usePending((s) => (isFresh(s.until) ? s.code : null));

/** One write after the other, so that an old one never wins. Without storage it is kept in memory only. */
let stored: Promise<unknown> = Promise.resolve();
const queue = (task: () => Promise<void>) => (stored = stored.then(task).catch(() => undefined));
let touched = false;

export function setPendingInvite(code: string | null) {
  touched = true;
  const until = Date.now() + KEPT_FOR;
  usePending.setState({ code, until });
  void queue(() => (code ? keychain.set(KEY, JSON.stringify({ code, until })) : keychain.remove(KEY)));
}

/** An app that stays in memory for days has to forget it too. */
function forgetOldInvite() {
  const { code, until } = usePending.getState();
  if (code && !isFresh(until)) setPendingInvite(null);
}

/** Brings back what was kept, unless a link was opened meanwhile. */
export function restorePendingInvite() {
  touched = false;
  return queue(async () => {
    const raw = await keychain.get(KEY);
    if (!raw) return;
    let code: string | null = null;
    let until = 0;
    try {
      const kept = JSON.parse(raw) as { code: string; until: number };
      until = kept.until;
      if (isFresh(until)) code = readInviteCode(kept.code);
    } catch {
      // Unreadable: forget it.
    }
    if (touched) return;
    if (code) usePending.setState({ code, until });
    else await keychain.remove(KEY);
  });
}

/** Mount once in the root layout. Whoever uses this phone next must not find someone else's invitation. */
export function useKeepInvite() {
  const { userId, state } = useSession();
  const before = useRef({ userId, state });
  useEffect(() => {
    void restorePendingInvite();
    const system = AppState.addEventListener('change', (next) => {
      if (next === 'active') forgetOldInvite();
    });
    return () => system.remove();
  }, []);
  useEffect(() => {
    const { userId: was, state: from } = before.current;
    before.current = { userId, state };
    // "Use a different address" also ends a session, but it is the same person starting again.
    if (was && !userId && from !== 'needsProfile') setPendingInvite(null);
  }, [userId, state]);
}
