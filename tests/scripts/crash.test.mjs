// What of a crash gets into the public report of a phone run (tools/android-ci/crash.mjs, journeys.sh, tools/ios/report.mjs). All crashes are made up.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { lastCrash } from '../../tools/android-ci/crash.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const APP = 'dev.thenote.app.preview';
// Looks like a key, a code and a letter, and is none.
const KEY = ['sb', 'secret', 'MadeUpForThisTest0123456789'].join('_'), CODE = '48151623', LETTER = 'There is soup in the fridge';
const log = (tag, lines) => lines.map((line) => `12-24 10:15:30.123  4321  4350 F ${tag.padEnd(8)}: ${line}`).join('\n');
const nativeCrash = ({ app = APP, thread = 'hermes-sampling', library = 'libhermes.so' } = {}) => log('DEBUG', [
  '*** *** *** *** *** *** *** *** *** *** *** *** *** *** *** ***',
  "Build fingerprint: 'google/sdk_gphone64_x86_64/emu64xa:14/UE1A/1:userdebug/dev-keys'",
  `Cmdline: ${app} ${KEY}`,
  `pid: 4321, tid: 4350, name: ${thread}  >>> ${app} <<<`,
  'signal 11 (SIGSEGV), code 1 (SEGV_MAPERR), fault addr 0x0000000048151623',
  `Abort message: '${LETTER} ${KEY}`,
  `      #00 pc 0000000000000001  ${KEY}'`,
  `    rax 0000000048151623  rbx 6e69207075  rcx ${CODE}`,
  '3 total frames',
  'backtrace:',
  `      #00 pc 0000000000a1b2c3  /data/app/~~Zz==/${app}-Yy==/base.apk!${library} (offset 0x1000) (facebook::hermes::Sampler::walk(int, char const*)+42) (BuildId: 0123456789abcdef0123456789abcdef01234567)`,
  `      #01 pc 0000000012345678  /apex/com.android.runtime/lib64/bionic/libc.so (__pthread_start(void*)+199)`,
  '      #02 pc 0000000000000000  <anonymous:7f0011223344>',
  'memory near rax ([anon:scudo:primary]):',
  `    0000000048151620 ${CODE} 6e69207075 ${LETTER}`,
  `      #03 pc 0000000000000003  ${KEY}`,
]);
const expected = [
  `SIGSEGV (SEGV_MAPERR) in ${APP}, thread hermes-sampling`,
  '  #00 0xa1b2c3 libhermes.so facebook::hermes::Sampler::walk(int, char const*)+42',
  '  #01 0x12345678 libc.so __pthread_start(void*)+199',
  '  #02 0x0 ?',
];
const javaCrash = log('AndroidRuntime', [
  'FATAL EXCEPTION: main', `Process: ${APP}, PID: 4321`, `java.lang.RuntimeException: Unable to open ${LETTER} ${KEY}`, `${CODE} ${LETTER}`,
  '\tat android.app.ActivityThread.performLaunchActivity(ActivityThread.java:3782)', `\tat ${LETTER}(${KEY})`, '\tat android.os.Looper.loop(Native Method)',
  `Caused by: java.lang.IllegalStateException: ${KEY}`, '\tat dev.thenote.app.MainApplication.onCreate(MainApplication.kt:41)', '\t... 11 more',
]);

test('a crash of native code: signal, process, thread and frames, and not a word of the rest', () => {
  assert.deepEqual(lastCrash(nativeCrash(), APP), expected);
  assert.deepEqual(lastCrash(nativeCrash().replaceAll('\n', '\r\n'), APP), expected);
  assert.equal(lastCrash(nativeCrash({ thread: `${LETTER} "${KEY}"` }), APP)[0], `SIGSEGV (SEGV_MAPERR) in ${APP}, thread ?`);
});

test('a crash of Java code: the kinds and the frames, without what the exceptions say', () => {
  assert.deepEqual(lastCrash(javaCrash, APP), [
    `Exception in ${APP}, thread main`, 'java.lang.RuntimeException', '  at android.app.ActivityThread.performLaunchActivity (ActivityThread.java:3782)',
    '  at android.os.Looper.loop (Native Method)', 'Caused by: java.lang.IllegalStateException', '  at dev.thenote.app.MainApplication.onCreate (MainApplication.kt:41)',
  ]);
});

test('the last crash of this app, not of another; a few dozen lines at most', () => {
  const other = nativeCrash({ app: 'com.android.systemui' });
  assert.deepEqual(lastCrash([nativeCrash({ library: 'libold.so' }), nativeCrash(), other].join('\n'), APP), expected);
  assert.equal(lastCrash([nativeCrash(), javaCrash].join('\n'), APP)[0], `Exception in ${APP}, thread main`);
  for (const text of ['', '--------- beginning of crash', other, nativeCrash({ app: `${APP}.other` })]) assert.deepEqual(lastCrash(text, APP), []);
  const deep = nativeCrash().replace('memory near', `${Array.from({ length: 300 }, () => '#09 pc 0a  /system/lib64/libart.so').join('\n12-24 10:15:30.123  4321  4350 F DEBUG   : ')}\n$&`);
  assert.equal(lastCrash(deep, APP).length, 41);
  const first = log('libc', [`Fatal signal 6 (SIGABRT), code -1 (SI_QUEUE), fault addr 0x${CODE} in tid 4350 (mqt_v_js), pid 4321 (${APP.slice(-15)})`]);
  assert.deepEqual(lastCrash(first, APP), [`SIGABRT (SI_QUEUE) in ${APP}, thread mqt_v_js`, '  The phone wrote no more about it.']);
  assert.deepEqual(lastCrash(`${first}\n${nativeCrash()}`, APP), expected);
  assert.deepEqual(lastCrash(first.replace(APP.slice(-15), 'ndroid.systemui'), APP), []);
});

// Windows has a bash of its own that is not the one of Git.
const bash = process.platform === 'win32' ? join(execFileSync('git', ['--exec-path'], { encoding: 'utf8' }).trim(), '../../../bin/bash.exe') : 'bash';
/** The ten journeys with a stand-in for the phone and for Maestro: 03 fails with a crash, 05 without one, 07 passes in spite of
 * one, and an older crash is there from before. */
function run(t, { empties = true } = {}) {
  const at = mkdtempSync(join(tmpdir(), 'the-note-crash-')).replaceAll('\\', '/');
  t.after(() => rmSync(at, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }));
  mkdirSync(`${at}/bin`);
  writeFileSync(`${at}/phone.txt`, nativeCrash({ library: 'libold.so' }));
  writeFileSync(`${at}/new.txt`, nativeCrash());
  writeFileSync(`${at}/bin/adb`, `#!/bin/sh\n[ "$1 $2 $3 $4 $5" = "-s phone logcat -b crash" ] || exit 9\ncase $6 in -c) ${empties ? `: > '${at}/phone.txt'` : 'exit 1'} ;; -d) cat '${at}/phone.txt' ;; *) exit 9 ;; esac\n`);
  writeFileSync(`${at}/maestro`, `#!/bin/sh\nfor flow; do :; done\ncase $flow in */03-*) cat '${at}/new.txt' > '${at}/phone.txt'; exit 1 ;; */05-*) exit 1 ;; */07-*) cat '${at}/new.txt' > '${at}/phone.txt' ;; esac\n`);
  for (const file of ['bin/adb', 'maestro']) chmodSync(`${at}/${file}`, 0o755);
  const { status, stderr } = spawnSync(bash, ['-c', 'PATH="$(cd "$1" && pwd)/bin:$PATH"; exec bash tools/android-ci/journeys.sh phone "$1/maestro" "$1/results"', '-', at], { cwd: root, encoding: 'utf8', env: { ...process.env, APP_ID: APP } });
  assert.equal(status, 1, stderr);
  return at;
}
function report(at, more = {}) {
  execFileSync(process.execPath, ['tools/ios/report.mjs', `${at}/results`, `${at}/report`], { cwd: root, env: { ...process.env, NOTE_BACKEND: '', APP: '', ...more } });
  assert.deepEqual(readdirSync(`${at}/report`), ['report.txt']);
  return readFileSync(`${at}/report/report.txt`, 'utf8');
}

test('a journey that fails brings its own crash into the report, and nothing secret with it', (t) => {
  const at = run(t);
  const text = report(at);
  assert.ok(text.includes(`== The app crashed in ${readdirSync(join(root, '.maestro')).find((name) => name.startsWith('03-')).replace('.yaml', '')}\n${expected.join('\n')}\n`), text);
  assert.equal(text.split('The app crashed in').length, 2);
  for (const word of [KEY, CODE, LETTER, 'libold', 'rax', 'memory']) assert.ok(!text.includes(word), word);
  // Not in the files the report is made of, either.
  for (const name of readdirSync(`${at}/results/logs`)) assert.ok(!readFileSync(`${at}/results/logs/${name}`, 'utf8').includes(KEY), name);
});

test('a crash log that could not be emptied is not read: the crash could be an old one', (t) => {
  const text = report(run(t, { empties: false }));
  assert.ok(text.includes('Not read: the crash log could not be emptied'));
  assert.ok(!text.includes('SIGSEGV'));
});

test('iPhone: the names of the crash reports of the app, when a step failed', (t) => {
  const at = mkdtempSync(join(tmpdir(), 'the-note-crash-'));
  t.after(() => rmSync(at, { recursive: true, force: true }));
  const folder = join(at, 'Library/Logs/DiagnosticReports');
  mkdirSync(folder, { recursive: true });
  mkdirSync(join(at, 'results'));
  for (const name of ['TheNotePreview-2026-12-24-101530.ips', 'Other-2026-12-24-101530.ips']) writeFileSync(join(folder, name), KEY);
  const mac = { HOME: at, APP: 'build/Release-iphonesimulator/TheNotePreview.app' };
  writeFileSync(join(at, 'results/steps.tsv'), 'journeys\tpassed\t5\n');
  assert.ok(!report(at, mac).includes('.ips'));
  writeFileSync(join(at, 'results/steps.tsv'), 'journeys\tFAILED\t5\n');
  const text = report(at, mac);
  assert.match(text, /== Crash reports of the app on this Mac\nTheNotePreview-2026-12-24-101530\.ips\n/);
  assert.ok(!text.includes('Other-') && !text.includes(KEY));
  assert.ok(existsSync(folder));
});
