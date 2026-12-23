import { useCallback, useEffect, useState } from 'react';

import { RESEND_SECONDS } from '@/data';
import { Button } from '@/ui/components';

/** Seconds until another code may be asked for, and what starts them again. */
export function useResendWait(first = 0) {
  const [wait, setWait] = useState<number>(first);
  const waiting = wait > 0;
  useEffect(() => {
    if (!waiting) return;
    const timer = setInterval(() => setWait((left) => Math.max(0, left - 1)), 1000);
    return () => clearInterval(timer);
  }, [waiting]);
  const start = useCallback(() => setWait(RESEND_SECONDS), []);
  return [wait, start] as const;
}

export interface ResendButtonProps { label: string; wait: number; disabled: boolean; onPress: () => void }

/** Counts down on screen; a screen reader is not told every second. */
export function ResendButton({ label, wait, disabled, onPress }: ResendButtonProps) {
  const waiting = wait > 0;
  return (
    <Button
      variant="quiet" label={waiting ? `${label} in ${wait} s` : label} accessibilityLabel={label}
      accessibilityHint={waiting ? 'Available in less than a minute' : undefined} disabled={waiting || disabled} onPress={onPress}
    />
  );
}
