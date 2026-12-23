import { create } from 'zustand';

import type { actions } from '@/data';

export type Consent = Awaited<ReturnType<typeof actions.consentStart>>;

/**
 * The consent in progress. Outlives the screen, because a live check happens in the browser, but not
 * the app. `userId` keeps it from being shown to the next person who signs in.
 */
export const useConsent = create<{ current: { userId: string; consent: Consent; granted: boolean } | null }>(() => ({
  current: null,
}));
