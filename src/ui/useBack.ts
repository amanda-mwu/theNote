import { useRouter } from 'expo-router';
import { useCallback } from 'react';

import { routes } from './routes';

/** Goes back, or home when the screen was opened from a link. */
export function useBack() {
  const router = useRouter();
  return useCallback(() => {
    if (router.canGoBack()) router.back();
    else router.replace(routes.home);
  }, [router]);
}
