import { getRandomBytes, randomUUID } from 'expo-crypto';
import { File, Paths } from 'expo-file-system';

/**
 * A file that disappears with the app. iOS keeps keychain items after the app is deleted, so its
 * absence means "newly installed" and old items must not sign anyone in.
 */
const marker = () => new File(Paths.document, 'installed');

export const device = {
  isFirstLaunch: async () => !marker().exists,
  markLaunched: async () => marker().create({ overwrite: true }),
  uuid: () => randomUUID(),
  /** 256 random bits for SQLCipher, as hex. */
  randomKey: () => Array.from(getRandomBytes(32), (byte) => byte.toString(16).padStart(2, '0')).join(''),
};
