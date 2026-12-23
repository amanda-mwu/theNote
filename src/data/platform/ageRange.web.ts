import type { AgeSignalPort } from '../ageSignal';
import { assertWeb } from './webOnly';

assertWeb();

/** The browser preview has no store and so no age signal. */
export const ageSignal: AgeSignalPort = {
  applies: async () => false,
  read: async () => ({ shared: true, maxAge: null }),
};
