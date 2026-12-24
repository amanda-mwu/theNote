import { useEffect, useRef } from 'react';
import { AccessibilityInfo, Platform } from 'react-native';

/**
 * Android reads out what changes inside an `accessibilityLiveRegion`; iPhones ignore that property and have to be told.
 * So every live region has one of these beside it (a test counts them). Say only what this person did or needs, never
 * anything about somebody else.
 */
export function announce(message: string, { queue = false }: { queue?: boolean } = {}) {
  if (Platform.OS !== 'ios') return;
  if (queue) AccessibilityInfo.announceForAccessibilityWithOptions(message, { queue: true });
  else AccessibilityInfo.announceForAccessibility(message);
}

/** Says a message when it appears, also when it is there from the start. `queue` waits for what is being said. */
export function useAnnounce(message: string | undefined, queue = false) {
  useEffect(() => {
    if (message) announce(message, { queue });
  }, [message, queue]);
}

/** For what is always on the page: silent at first, because it is read in its place, and said when it changes. */
export function useAnnounceChange(message: string | undefined) {
  const before = useRef(message);
  useEffect(() => {
    if (before.current === message) return;
    before.current = message;
    if (message) announce(message);
  }, [message]);
}
