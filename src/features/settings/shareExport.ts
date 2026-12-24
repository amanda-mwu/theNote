import { File, Paths } from 'expo-file-system';
import { isAvailableAsync, shareAsync } from 'expo-sharing';

import { AppError } from '@/domain/errors';

const EXPORT = 'the-note-export.json';
const RECOVERY = 'the-note-recovery-code.txt';
const file = (name: string) => new File(Paths.cache, name);

/** These files are readable text, so no copy is left lying around: not when the page closes, nor after the app was stopped. */
export function removeSharedFiles() {
  for (const name of [EXPORT, RECOVERY]) {
    try {
      const old = file(name);
      if (old.exists) old.delete();
    } catch {
      // Still open in another app: the next visit tries again.
    }
  }
}

/** Opens the system's share sheet with one readable file. */
async function share(name: string, text: string, options: { mimeType: string; UTI: string; dialogTitle: string }) {
  if (!(await isAvailableAsync())) throw new AppError('unknown');
  const target = file(name);
  target.create({ overwrite: true });
  await target.write(text);
  await shareAsync(target.uri, options);
}

export const shareExport = (data: unknown): Promise<void> =>
  share(EXPORT, JSON.stringify(data, null, 2), { mimeType: 'application/json', UTI: 'public.json', dialogTitle: 'Save your copy' });

export const shareRecoveryCode = (text: string): Promise<void> =>
  share(RECOVERY, text, { mimeType: 'text/plain', UTI: 'public.plain-text', dialogTitle: 'Save your recovery code' });
