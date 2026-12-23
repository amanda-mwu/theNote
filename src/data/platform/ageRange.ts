import * as AgeRange from 'expo-age-range';

import { Platform } from 'react-native';

import { AGE_GATES, maxAgeOf, type AgeSignalPort } from '../ageSignal';

/** iOS 26 and Google Play. Older systems answer "18 or older" with no upper bound. */
export const ageSignal: AgeSignalPort = {
  applies: () => AgeRange.isEligibleForAgeFeaturesAsync().catch(() => null),
  async read() {
    // Android asks here; iOS asks inside `requestAgeRangeAsync` and rejects when declined.
    const status = await AgeRange.requestAgeSignalsAccessAsync();
    if (status !== null && status !== 'SHARED') return { shared: false, maxAge: null };
    try {
      const range = await AgeRange.requestAgeRangeAsync(AGE_GATES);
      return { shared: true, maxAge: maxAgeOf(Platform.OS, range.lowerBound, range.upperBound) };
    } catch (error) {
      // Only a "no" pauses the question. Anything else (not signed in to iCloud, for example) is tried at the next launch.
      if ((error as { code?: string }).code === 'ERR_AGE_RANGE_USER_DECLINED') return { shared: false, maxAge: null };
      throw error;
    }
  },
};
