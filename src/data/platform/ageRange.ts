import * as AgeRange from 'expo-age-range';

import type { AgeSignalPort } from '../ageSignal';

/** iOS 26 and Google Play. Older systems answer "18 or older" with no upper bound. */
export const ageSignal: AgeSignalPort = {
  applies: () => AgeRange.isEligibleForAgeFeaturesAsync().catch(() => null),
  async read() {
    // Android asks here; iOS asks inside `requestAgeRangeAsync` and rejects when declined.
    const status = await AgeRange.requestAgeSignalsAccessAsync();
    if (status !== null && status !== 'SHARED') return { shared: false, maxAge: null };
    try {
      const range = await AgeRange.requestAgeRangeAsync({ threshold1: 13, threshold2: 18 });
      return { shared: true, maxAge: range.upperBound };
    } catch {
      return { shared: false, maxAge: null };
    }
  },
};
