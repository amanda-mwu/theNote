import type { Href } from 'expo-router';
import { useState } from 'react';
import { create } from 'zustand';

import { useSession, type SessionState } from '@/data';

type Purpose = 'signUp' | 'signIn';

interface StartFlow {
  purpose: Purpose;
  /** Typed on the email screen. Kept here so that it never appears in an address or a log. */
  email: string;
  /** True from creating the profile until the first steps are done; the app opens after that. */
  welcoming: boolean;
  /** Where the person wants to go once the app is open. */
  next: Href | null;
}

/** What the start screens hand to each other. In memory only. */
export const useStartFlow = create<StartFlow>(() => ({ purpose: 'signIn', email: '', welcoming: false, next: null }));
export const setStartFlow = (patch: Partial<StartFlow>) => useStartFlow.setState(patch);

/**
 * The last state that was not `loading`. Entering a code passes through `loading` for a moment;
 * the screens that were open stay, so nobody is thrown back to the first page meanwhile.
 */
export function useSettledState(): Exclude<SessionState, 'loading'> | undefined {
  const { state } = useSession();
  const [settled, setSettled] = useState(state === 'loading' ? undefined : state);
  if (state === 'loading' || state === settled) return settled;
  setSettled(state);
  return state;
}
