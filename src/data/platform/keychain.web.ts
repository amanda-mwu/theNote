import type { KeyValue } from '../secureStore';
import { assertWeb } from './webOnly';

assertWeb();

/** Development preview only: the browser has no secure storage. */
export const keychain: KeyValue = {
  get: async (key) => window.localStorage.getItem(key),
  set: async (key, value) => window.localStorage.setItem(key, value),
  remove: async (key) => window.localStorage.removeItem(key),
};
