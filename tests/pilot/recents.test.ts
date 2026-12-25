/** No letter in the app switcher. Whether it works shows only on a phone (docs/QA_RESULTS.md); this keeps every part of it in place. */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';

interface Written { language: string; contents: string }
type Mod = (config: object) => Promise<{ modResults: Written }>;
interface Built { mods: { android: { mainActivity: Mod }; ios: { appDelegate: Mod } } }

/** A file of the native project as this version of Expo writes it. */
const template = (start: string) => {
  const all = gunzipSync(readFileSync(join(__dirname, '../../node_modules/expo/template.tgz'))).toString('utf8');
  const from = all.indexOf(start);
  return all.slice(from, all.indexOf('\0', from));
};
const ACTIVITY = template('package com.helloworld\n\nimport android.os.Build\n');
const DELEGATE = template('internal import Expo\n');
const run = (system: 'android' | 'ios', contents: string, name = 'private-recents', language = system === 'ios' ? 'swift' : 'kt') => {
  const { mods } = jest.requireActual<(config: object) => Built>(`../../plugins/${name}.js`)({ name: 'x', slug: 'x' });
  const mod = system === 'ios' ? mods.ios.appDelegate : mods.android.mainActivity;
  return mod({ modRequest: { nextMod: (c: unknown) => c }, modResults: { language, contents } }).then((c) => c.modResults.contents);
};

it('Android: covers on every sign of leaving, and lets go again on every sign of coming back', async () => {
  const done = await run('android', ACTIVITY);
  const [activity, cover] = done.split('private class LeavingCover(') as [string, string];
  expect(cover).toBeDefined();
  expect(activity).toMatch(/super\.onCreate\(null\)\s+cover\.begin\(\)/);
  expect(activity).toMatch(/override fun onPause\(\) \{\s+cover\.resumed = false\s+super\.onPause\(\)/);
  expect(activity).toMatch(/override fun onResume\(\) \{\s+super\.onResume\(\)\s+cover\.resumed = true/);
  expect(activity).toMatch(/override fun onTopResumedActivityChanged\(isTop\w+: Boolean\) \{[^}]+cover\.top = isTop/);
  expect(activity).toMatch(/override fun onMultiWindowModeChanged\([^{]+\{[^}]+cover\.look\(\)/);
  expect(activity).toMatch(/override fun onDestroy\(\) \{\s+cover\.end\(\)/);
  // Every dialog is a window of its own: for the first start, and for an app that is running already.
  expect(cover).toMatch(/addReactInstanceEventListener\(this\)\s+it\.currentReactContext\?\.addExtraWindowEventListener\(this\)/);
  expect(cover).toMatch(/onReactContextInitialized\([^)]*\) = context\.addExtraWindowEventListener\(this\)/);
  // What would forbid an ordinary screenshot is there only while the app is away. Android 7, 9 and 10 have no other way to hide a letter
  // (owner's rule of 2026-12-24: only where nothing else works). Seen on virtual phones.
  expect(cover).toContain('private val noScreenshots = Build.VERSION.SDK_INT < Build.VERSION_CODES.O || Build.VERSION.SDK_INT in Build.VERSION_CODES.P..Build.VERSION_CODES.Q');
  expect(cover).toContain('if (resumed && !noScreenshots) window.clearFlags(secure) else window.addFlags(secure)');
  expect(cover.split('addFlags(')).toHaveLength(2);
  expect(cover).toContain('activity.setRecentsScreenshotEnabled(false)');
  // Android 13 keeps no picture, but shows the page live, and tells of the switcher only by the focus. Seen on a virtual phone.
  expect(cover).toContain('private val byFocus = Build.VERSION.SDK_INT in Build.VERSION_CODES.R..Build.VERSION_CODES.TIRAMISU');
  expect(await run('android', done)).toBe(done);
});

it('Android: a tap on the paper presses nothing below it, in the page and in every dialog', async () => {
  for (const [first, second] of [['private-recents', 'escape-closes-dialogs'], ['escape-closes-dialogs', 'private-recents']] as const) {
    const done = await run('android', await run('android', ACTIVITY, first), second);
    expect(done).toContain('override fun dispatchTouchEvent(event: android.view.MotionEvent): Boolean = cover.touch(window, event) { super.dispatchTouchEvent(it) }');
    expect(done).toContain('override fun dispatchTouchEvent(event: android.view.MotionEvent): Boolean = touch(window, event) { own.dispatchTouchEvent(it) }');
    // Both changes put themselves around what the dialog had before, so neither takes the place of the other.
    expect(done.split('android.view.Window.Callback by own {')).toHaveLength(3);
    expect(done).toMatch(/if \(papers\[window\] != null && !deaf\) \{\s+deaf = true/);
    expect(done).toContain('return deaf || give(event)');
    // A press that the paper interrupts is let go of. Otherwise the first tap after coming back would be lost.
    expect(done).toMatch(/if \(!begins\) \{[^}]+MotionEvent\.obtain\(began, event\.eventTime, android\.view\.MotionEvent\.ACTION_CANCEL, [^}]+give\(stop\)/);
    expect(await run('android', done)).toBe(done);
    expect(await run('android', done, 'escape-closes-dialogs')).toBe(done);
  }
});

it('Android: a late word about the focus finds no dialog that is gone, and is heard only once; no paper stays behind', async () => {
  const done = await run('android', ACTIVITY);
  // An activity made anew on the screen gets the view of the old one: a paper left on it hid the page for good. Seen on a virtual phone.
  expect(done).toMatch(/fun end\(\) \{[\s\S]+?for \(\(window, paper\) in papers\) \{\s+window\.decorView\.viewTreeObserver\.removeOnWindowFocusChangeListener\(focus\)\s+if \(paper != null\) window\.decorView\.overlay\.remove\(paper\)\s+\}\s+papers\.clear\(\)/);
  expect(done.split('addOnWindowFocusChangeListener(focus)')).toHaveLength(2);
  expect(done).toMatch(/root\.viewTreeObserver\.removeOnWindowFocusChangeListener\(focus\)\s+root\.viewTreeObserver\.addOnWindowFocusChangeListener\(focus\)/);
});

/**
 * On Android the paper reaches the page and the dialogs of React Native, because only those tell of their windows. A dialog of the system
 * (Alert, a list of actions, a calendar) opens a window nobody tells about, so its words would stay readable. The app has dialogs of its own.
 */
it('uses no dialog that the paper cannot reach', () => {
  const src = join(__dirname, '../../src');
  const files = readdirSync(src, { recursive: true, encoding: 'utf8' }).filter((name) => /\.tsx?$/.test(name));
  expect(files.length).toBeGreaterThan(50);
  const system = /\bAlert\s*[.,}]|ActionSheetIOS|DatePicker|TimePicker|datetimepicker/i;
  for (const sample of ["import { Alert, View } from 'react-native';", "Alert.alert('x')", "from '@react-native-community/datetimepicker'"]) expect(sample).toMatch(system);
  expect(files.filter((name) => system.test(readFileSync(join(src, name), 'utf8')))).toEqual([]);
  const { dependencies } = jest.requireActual<{ dependencies: Record<string, string> }>('../../package.json');
  expect(Object.keys(dependencies).filter((name) => /date-?time-?picker|action-?sheet|dialog/i.test(name))).toEqual([]);
});

it('iPhone: a window above the dialogs before iOS takes its picture, in any order with the other change of this file', async () => {
  for (const [first, second] of [['private-recents', 'no-reply-cache'], ['no-reply-cache', 'private-recents']] as const) {
    const done = await run('ios', await run('ios', DELEGATE, first), second);
    const at = (text: string) => { expect(done.split(text)).toHaveLength(2); return done.indexOf(text); };
    expect(at('LeavingCover.shared.watch()')).toBeLessThan(at('let delegate = ReactNativeDelegate()'));
    at('URLCache.shared =');
    expect(done).toMatch(/#selector\(leave\(_:\)\), name: UIScene\.willDeactivateNotification/);
    expect(done).toMatch(/#selector\(come\), name: UIScene\.didActivateNotification/);
    expect(done).toContain('window.windowLevel = .alert + 1');
    expect(await run('ios', done)).toBe(done);
  }
});

it('refuses to build when Expo writes a file differently', async () => {
  await expect(run('android', 'class MainActivity')).rejects.toThrow('private-recents');
  await expect(run('android', ACTIVITY.replace('ReactActivity() {', 'ReactActivity(), Other {'))).rejects.toThrow('private-recents');
  await expect(run('android', ACTIVITY, 'private-recents', 'java')).rejects.toThrow('private-recents');
  // An older paper, or something else of that name, is no reason to believe that the letters are covered.
  await expect(run('android', `${ACTIVITY}\nprivate class LeavingCover\n`)).rejects.toThrow('private-recents');
  await expect(run('ios', `${DELEGATE}\nfinal class LeavingCover {}\n`)).rejects.toThrow('private-recents');
  await expect(run('ios', 'class AppDelegate {}')).rejects.toThrow('private-recents');
  await expect(run('ios', DELEGATE, 'private-recents', 'objcpp')).rejects.toThrow('private-recents');
});
