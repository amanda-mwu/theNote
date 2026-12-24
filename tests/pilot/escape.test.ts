/** Escape used to close a dialog behind the app's back. Whether it works shows only on a phone (docs/QA_RESULTS.md); this keeps every part of it in place. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';

interface Activity { language: string; contents: string }
interface Built { mods: { android: { mainActivity: (config: object) => Promise<{ modResults: Activity }> } } }

const template = () => {
  const all = gunzipSync(readFileSync(join(__dirname, '../../node_modules/expo/template.tgz'))).toString('utf8');
  const from = all.indexOf('package com.helloworld\n\nimport android.os.Build\n');
  return all.slice(from, all.indexOf('\0', from));
};
const run = (name: string, contents: string, language = 'kt') => {
  const { mods } = jest.requireActual<(config: object) => Built>(`../../plugins/${name}.js`)({ name: 'x', slug: 'x' });
  return mods.android.mainActivity({ modRequest: { nextMod: (c: unknown) => c }, modResults: { language, contents } }).then((c) => c.modResults.contents);
};
const NAME = 'escape-closes-dialogs';

it('listens for dialogs once the app has started, together with the other change of this file, in any order', async () => {
  for (const [first, second] of [[NAME, 'private-recents'], ['private-recents', NAME]] as const) {
    const done = await run(second, await run(first, template()));
    expect(done.split('addReactInstanceEventListener(EscapeIsBack)')).toHaveLength(2);
    expect(done.indexOf('super.onCreate(null)')).toBeLessThan(done.indexOf('addReactInstanceEventListener(EscapeIsBack)'));
    expect(done.split('private object EscapeIsBack')).toHaveLength(2);
    // For the first start, for an app that is running already, and for every dialog that opens.
    expect(done).toMatch(/host\.addReactInstanceEventListener\(EscapeIsBack\)\s+host\.currentReactContext\?\.addExtraWindowEventListener\(EscapeIsBack\)/);
    expect(done).toMatch(/onReactContextInitialized\([^)]*\) = context\.addExtraWindowEventListener\(this\)/);
    expect(done).toMatch(/window\.callback = object[^{]+\{\s+override fun dispatchKeyEvent[^=]+= own\.dispatchKeyEvent\(\s+if \(event\.keyCode == [\w.]+KEYCODE_ESCAPE\) [\w.]+KeyEvent\(event\.action, [\w.]+KEYCODE_BACK\) else event\)/);
    expect(done).toContain('setRecentsScreenshotEnabled(false)');
    expect(await run(NAME, done)).toBe(done);
  }
});

it('refuses to build when Expo writes the file differently', async () => {
  await expect(run(NAME, 'class MainActivity')).rejects.toThrow(NAME);
  await expect(run(NAME, template(), 'java')).rejects.toThrow(NAME);
});
