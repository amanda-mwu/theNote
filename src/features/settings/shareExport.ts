import { File, Paths } from 'expo-file-system';
import { isAvailableAsync, shareAsync } from 'expo-sharing';

import { AppError } from '@/domain/errors';

const NAME = 'the-note-export.json';
const file = () => new File(Paths.cache, NAME);

/** The export is readable text, so no copy is left lying around in the app. */
export function removeExportFile() {
  try {
    const old = file();
    if (old.exists) old.delete();
  } catch {
    // Still open in another app: the next visit tries again.
  }
}

/** Opens the system's share sheet with the export as one readable file. */
export async function shareExport(data: unknown): Promise<void> {
  if (!(await isAvailableAsync())) throw new AppError('unknown');
  const target = file();
  target.create({ overwrite: true });
  await target.write(JSON.stringify(data, null, 2));
  await shareAsync(target.uri, { mimeType: 'application/json', UTI: 'public.json', dialogTitle: 'Save your copy' });
}
