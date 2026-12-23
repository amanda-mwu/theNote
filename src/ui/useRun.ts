import * as Haptics from 'expo-haptics';
import { useCallback, useEffect, useRef, useState } from 'react';

import { errorCode, usePreferences } from '@/data';
import { ERROR_TEXT, type ErrorCode } from '@/domain/errors';
import { useToast, type HapticCue } from './components';

/** Haptic feedback that respects the person's setting. Pass it to components as `onHaptic`. */
export function useHaptic() {
  const enabled = usePreferences()?.haptics ?? true;
  return useCallback(
    (cue: HapticCue) => {
      if (!enabled || process.env.EXPO_OS === 'web') return;
      const played =
        cue === 'success'
          ? Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
          : Haptics.impactAsync(cue === 'seal' ? Haptics.ImpactFeedbackStyle.Medium : Haptics.ImpactFeedbackStyle.Light);
      played.catch(() => undefined); // not every device can vibrate
    },
    [enabled],
  );
}

/**
 * Runs an action once at a time. Failures appear as a toast, unless `onError` returns true
 * because the screen shows them itself. Resolves to undefined after a failure.
 */
export function useRun() {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const run = useCallback(
    async <T,>(task: () => Promise<T>, onError?: (code: ErrorCode) => boolean | void): Promise<T | undefined> => {
      if (running.current) return undefined;
      running.current = true;
      setBusy(true);
      try {
        return await task();
      } catch (error) {
        const code = errorCode(error);
        if (!onError?.(code)) toast.show({ message: ERROR_TEXT[code], tone: 'error' });
        return undefined;
      } finally {
        running.current = false;
        if (mounted.current) setBusy(false);
      }
    },
    [toast],
  );
  return { run, busy };
}
