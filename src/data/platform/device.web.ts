import { getRandomBytes, randomUUID } from 'expo-crypto';

import { assertWeb } from './webOnly';

assertWeb();

export const device = {
  isFirstLaunch: async () => false,
  markLaunched: async () => undefined,
  uuid: () => randomUUID(),
  randomKey: () => Array.from(getRandomBytes(32), (byte) => byte.toString(16).padStart(2, '0')).join(''),
};
