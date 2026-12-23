import { Platform } from 'react-native';

/** Browser stand-ins are not encrypted, so they refuse to run anywhere else. */
export function assertWeb() {
  if (Platform.OS !== 'web') throw new Error('Browser storage cannot be used in a native build.');
}
