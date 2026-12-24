import { useRouter } from 'expo-router';
import { useCallback } from 'react';

import { useSession, type SessionState } from '@/data';
import { routes } from '@/ui/routes';

import { useStartFlow } from './flow';

/** The one page that is open in each state before the app itself. */
const START = {
  signedOut: routes.welcome, needsProfile: routes.profile, childEnrolled: routes.profile, consentRequired: routes.permission, suspended: routes.paused,
} satisfies Partial<Record<SessionState, unknown>>;

/**
 * Goes back. When nothing is behind the screen, because it was opened from a link or the pages behind it were closed: the notes, or the page
 * that stands before it now. The notes would not open then, and the button would do nothing.
 */
export function useBack() {
  const router = useRouter();
  const { state, needsTerms } = useSession();
  const welcoming = useStartFlow((s) => s.welcoming);
  const first = state === 'ready' || state === 'loading'
    ? needsTerms ? routes.terms : welcoming ? routes.firstSteps : routes.notes
    : START[state];
  return useCallback(() => {
    if (router.canGoBack()) router.back();
    else router.replace(first);
  }, [router, first]);
}
