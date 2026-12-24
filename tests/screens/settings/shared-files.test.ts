/** The two files that leave the app as readable text. No copy may stay behind. */
import { removeSharedFiles, shareExport, shareRecoveryCode } from '@/features/settings/shareExport';

const mockDisk = new Map<string, string>();
const mockOpen = new Set<string>();
const mockShared: { uri: string; text: string | undefined }[] = [];
jest.mock('expo-file-system', () => ({
  Paths: { cache: 'cache' },
  File: class {
    uri: string;
    constructor(folder: string, name: string) {
      this.uri = `${folder}/${name}`;
    }
    get exists() {
      return mockDisk.has(this.uri);
    }
    create() {
      mockDisk.set(this.uri, '');
    }
    async write(text: string) {
      mockDisk.set(this.uri, text);
    }
    delete() {
      if (mockOpen.has(this.uri)) throw new Error('open elsewhere');
      mockDisk.delete(this.uri);
    }
  },
}));
jest.mock('expo-sharing', () => ({
  isAvailableAsync: async () => true,
  shareAsync: async (uri: string) => void mockShared.push({ uri, text: mockDisk.get(uri) }),
}));

beforeEach(() => {
  mockDisk.clear();
  mockOpen.clear();
  mockShared.length = 0;
});

it('hands over the words that were asked for', async () => {
  await shareExport({ name: 'Ana' });
  await shareRecoveryCode('ABCD-EFGH');
  expect(mockShared).toEqual([
    { uri: 'cache/the-note-export.json', text: '{\n  "name": "Ana"\n}' }, { uri: 'cache/the-note-recovery-code.txt', text: 'ABCD-EFGH' },
  ]);
});
it('leaves neither file behind', async () => {
  await shareExport({});
  await shareRecoveryCode('ABCD-EFGH');
  expect(mockDisk.size).toBe(2);
  removeSharedFiles();
  expect([...mockDisk.keys()]).toEqual([]);
});
it('removes the recovery code even when the export is still open in another app', async () => {
  await shareExport({});
  await shareRecoveryCode('ABCD-EFGH');
  mockOpen.add('cache/the-note-export.json');
  removeSharedFiles();
  expect([...mockDisk.keys()]).toEqual(['cache/the-note-export.json']);
});
