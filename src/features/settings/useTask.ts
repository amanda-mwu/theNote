import { useCallback, useState } from 'react';

import { ERROR_TEXT, type ErrorCode } from '@/domain/errors';
import { useRun } from '@/ui/useRun';

/** `useRun` with the message kept here, for dialogs and forms: a toast would be hidden behind a dialog. */
export function useTask() {
  const { run: start, busy } = useRun();
  const [error, setError] = useState<string>();
  const clear = useCallback(() => setError(undefined), []);
  const run = useCallback(
    <T,>(task: () => Promise<T>, onError?: (code: ErrorCode) => boolean | void) => {
      setError(undefined);
      return start(task, (code) => {
        if (!onError?.(code)) setError(ERROR_TEXT[code]);
        return true;
      });
    },
    [start],
  );
  return { run, busy, error, clear };
}
