import * as SecureStore from 'expo-secure-store';

import type { KeyValue } from '../secureStore';

/** Never copied to backups or to another device, and readable only while this one is unlocked. */
const options: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
};

export const keychain: KeyValue = {
  get: (key) => SecureStore.getItemAsync(key, options),
  set: (key, value) => SecureStore.setItemAsync(key, value, options),
  remove: (key) => SecureStore.deleteItemAsync(key, options),
};
