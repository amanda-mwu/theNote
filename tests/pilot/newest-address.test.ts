/** A tap on the widget or a link while Android had ended the app in the background. Tried on a virtual phone (docs/QA_RESULTS.md); this keeps it in place. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';

interface Written { language: string; contents: string }
interface Built { mods: { android: { mainActivity: (config: object) => Promise<{ modResults: Written }> } } }
const template = () => {
  const all = gunzipSync(readFileSync(join(__dirname, '../../node_modules/expo/template.tgz'))).toString('utf8');
  const from = all.indexOf('package com.helloworld\n\nimport android.os.Build\n');
  return all.slice(from, all.indexOf('\0', from));
};
const run = (name: string, contents: string, language = 'kt') =>
  jest.requireActual<(config: object) => Built>(`../../plugins/${name}.js`)({ name: 'x', slug: 'x' }).mods.android
    .mainActivity({ modRequest: { nextMod: (c: unknown) => c }, modResults: { language, contents } }).then((c) => c.modResults.contents);

it('the newest address counts, and a page that is only brought back has none; in any order with the cover', async () => {
  const [one, other] = [await run('private-recents', await run('newest-address', template())), await run('newest-address', await run('private-recents', template()))];
  for (const done of [one, other]) {
    expect(done).toMatch(/override fun onNewIntent\(intent: android\.content\.Intent\) \{\s+setIntent\(intent\)\s+super\.onNewIntent\(intent\)/);
    expect(done).toMatch(/override fun onCreate\(savedInstanceState: Bundle\?\) \{[\s\S]+FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY != 0\s+if \(savedInstanceState != null \|\| fromRecents\) setIntent\([^\n]+ACTION_MAIN\)\)\s+super\.onCreate\(null\)\s+cover\.begin\(\)/);
  }
});

it('says so when the native project looks different', async () => {
  await expect(run('newest-address', template(), 'java')).rejects.toThrow('looks different');
  await expect(run('newest-address', template().replace('super.onCreate(null)', 'super.onCreate(savedInstanceState)'))).rejects.toThrow('looks different');
  await expect(run('newest-address', await run('newest-address', template()))).rejects.toThrow('looks different');
});
