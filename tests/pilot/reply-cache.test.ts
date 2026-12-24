/** iOS writes the server's replies to a plain file unless it is told not to. Found by tools/ios/storage.mjs on a virtual iPhone. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';

interface Delegate { language: string; contents: string }
interface Built { mods: { ios: { appDelegate: (config: object) => Promise<{ modResults: Delegate }> } } }

/** The start of the iPhone app as this version of Expo writes it. */
const template = () => {
  const all = gunzipSync(readFileSync(join(__dirname, '../../node_modules/expo/template.tgz'))).toString('utf8');
  const from = all.indexOf('internal import Expo\n');
  return all.slice(from, all.indexOf('\0', from));
};
const run = (contents: string, language = 'swift') => {
  const { mods } = jest.requireActual<(config: object) => Built>('../../plugins/no-reply-cache.js')({ name: 'x', slug: 'x' });
  return mods.ios.appDelegate({ modRequest: { nextMod: (c: unknown) => c }, modResults: { language, contents } }).then((c) => c.modResults.contents);
};

it('is off, and emptied, before React Native starts', async () => {
  const plain = template();
  const done = await run(plain);
  const at = (text: string) => { expect(done.split(text)).toHaveLength(2); return done.indexOf(text); };
  expect(at('FileManager.default.removeItem(')).toBeLessThan(at('URLCache.shared = URLCache(memoryCapacity: 0, diskCapacity: 0)'));
  expect(at('URLCache.shared = URLCache(')).toBeLessThan(at('let delegate = ReactNativeDelegate()'));
  // Each name and the folder: a wrong one would only show in the simulator.
  at('FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0].appendingPathComponent(Bundle.main.bundleIdentifier ?? "")');
  at('for name in ["Cache.db", "Cache.db-wal", "Cache.db-shm", "fsCachedData"] {');
  expect(at('-> Bool {')).toBeLessThan(at('FileManager.default.removeItem('));
  expect(done.split('URLCache.shared')).toHaveLength(2); // reading it would open the old files
  expect(await run(done)).toBe(done); // once is enough
});

it('refuses to build an app without it', async () => {
  await expect(run('class AppDelegate {}')).rejects.toThrow('no-reply-cache');
  await expect(run(template(), 'objcpp')).rejects.toThrow('no-reply-cache');
});
