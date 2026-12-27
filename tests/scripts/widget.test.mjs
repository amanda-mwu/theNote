// tools/widget: the pictures of the iPhone widget. A Mac is needed for the real thing, so here everything that belongs to one is a stand-in:
// a home screen that is one colour for each record. It shows that a drawing that comes late is waited for, and that one that never comes is told.
import assert from 'node:assert/strict';
import { execFile, execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { records } from '../../tools/widget/records.mjs';
import { changed } from '../../tools/widget/same.mjs';

const root = fileURLToPath(new URL('../..', import.meta.url));
const folder = process.env.WIDGET_TRY ?? mkdtempSync(join(tmpdir(), 'widget-'));
after(() => process.env.WIDGET_TRY || rmSync(folder, { recursive: true, force: true }));

const frames = { screen: [100, 200], small: [10, 10, 40, 40], medium: [10, 60, 80, 40] };
const below = { screen: [100, 200], small: [10, 130, 80, 50], medium: [10, 130, 80, 50] };
/** A picture of a home screen at twice its size. */
function bmp(colour, { point, upright = true, width = 200, height = 400 } = {}) {
  const file = Buffer.alloc(54 + width * height * 4);
  file.write('BM');
  for (const [at, value] of [[10, 54], [14, 40], [18, width], [22, upright ? height : -height]]) file.writeInt32LE(value, at);
  file.writeUInt16LE(32, 28);
  for (let p = 54; p < file.length; p += 4) file.writeUInt32LE(colour, p);
  if (point) {
    const [x, y, wide, high, other] = point;
    for (let j = y; j < y + high; j++) for (let i = x; i < x + wide; i++) file.writeUInt32LE(other, 54 + ((upright ? height - 1 - j : j) * width + i) * 4);
  }
  return file;
}

test('two pictures are the same when the widgets are, whatever moves around them', () => {
  for (const upright of [true, false]) {
    const plain = bmp(0x336699, { upright });
    assert.equal(changed(plain, bmp(0x336699, { upright }), frames), 0);
    assert.equal(changed(plain, bmp(0x336699, { upright, point: [0, 300, 200, 100, 0] }), frames), 0); // below both
    assert.ok(changed(plain, bmp(0x336699, { upright, point: [30, 30, 20, 20, 0] }), frames) > 0.01); // in the small one
    assert.ok(changed(plain, bmp(0x336699, { upright, point: [150, 180, 20, 10, 0] }), frames) > 0.01); // in the medium one
  }
  assert.equal(changed(bmp(1), bmp(1, { width: 100 }), frames), 1);
  assert.throws(() => changed(bmp(1), bmp(1), { ...frames, medium: [50, 60, 80, 40] }), /outside/);
  assert.throws(() => changed(Buffer.from('PNG'), bmp(1), frames), /BMP/);
});

test('the pictures show every state and every color in light and dark, and no two neighbours look the same', () => {
  for (const look of ['light', 'dark']) {
    const list = records(look);
    const told = list.map(([, text]) => (text ? JSON.parse(text) : { mail: 'empty', color: 'forest', look: 'system' }));
    assert.equal(new Set(told.map(({ mail }) => mail)).size, 11);
    assert.equal(new Set(told.map(({ color }) => color)).size, 6);
    assert.ok(told.some((one) => one.look !== 'system' && one.look !== look));
    assert.equal(new Set(list.map(([name]) => name)).size, list.length);
    for (let i = 1; i < told.length; i++) assert.notDeepEqual([told[i].mail, told[i].color, told[i].look], [told[i - 1].mail, told[i - 1].color, told[i - 1].look]);
  }
});

const bash = process.platform === 'win32' ? join(execFileSync('git', ['--exec-path'], { encoding: 'utf8' }).trim(), '../../../bin/bash.exe') : 'bash';
const slashes = (path) => path.replaceAll('\\', '/');

const FEW = ['empty', 'notes', 'question-answer', 'everything-burgundy', 'signed-out'];

/** home.sh with stand-ins. `late`: pictures until a new drawing shows. `deaf`: the widget is never drawn again. `lost`: always the page of the app. */
async function run(name, { late = 1, deaf = false, lost = false, breaks = '' } = {}) {
  const at = join(folder, name);
  for (const part of ['bin', 'phone/Documents', 'group/Library/Application Support', 'Real.app/PlugIns/MailboxExtension.appex', 'Stand.app', 'backend', 'pg']) mkdirSync(join(at, part), { recursive: true });
  writeFileSync(join(at, 'backend/pgbin'), slashes(join(at, 'bin')));
  const program = (file, text) => writeFileSync(join(at, 'bin', file), `#!/usr/bin/env bash\nat='${slashes(at)}'\nrecord="$at/group/Library/Application Support/mailbox.json"\n${text}\n`, { mode: 0o755 });
  program('xcrun', `
shift # simctl
echo "$*" >> "$at/calls"
case "$1 \${4:-}" in
  "get_app_container groups") printf 'group.other\\t%s\\ngroup.dev.thenote.app.preview\\t%s\\n' /nowhere "$(cd "$at/group" && pwd)" ;;
  "get_app_container data") echo "$at/phone" ;;
esac
case $1 in
  install) basename "$3" .app > "$at/app" ;;
  launch)
    echo away > "$at/place" # An app that ends leaves the page with its icon.
    shift; [ "$1" = --terminate-running-process ] && shift
    if [ "$(cat "$at/app")" = Real ]; then [ '${breaks}' = clear ] || rm -f "$record"; exit 0; fi
    case $3 in
      show) printf '%s' "$4" > "$record"; echo "shown; on the home screen: systemMedium systemSmall" > "$at/phone/Documents/said.txt" ;;
      clear) rm -f "$record"; echo "cleared; on the home screen: systemMedium systemSmall" > "$at/phone/Documents/said.txt" ;;
      draw) for i in 1 2 3 4 5 6 7 8; do echo x > "$at/phone/Documents/drawn-$i.png"; done; echo drawn > "$at/phone/Documents/said.txt" ;;
    esac ;;
  ui) echo "$4" > "$at/look" ;;
  io)
    wanted="$(cat "$record" 2> /dev/null; cat "$at/look" 2> /dev/null)"
    if [ "$wanted" != "$(cat "$at/drawn" 2> /dev/null)" ] && [ '${deaf}' = false ]; then
      left=$(($(cat "$at/left" 2> /dev/null || echo ${late}) - 1)); echo "$left" > "$at/left"
      [ "$left" -gt 0 ] || { printf '%s' "$wanted" > "$at/drawn"; rm "$at/left"; }
    fi
    { cat "$at/place"; [ "$(cat "$at/place")" = away ] || cat "$at/drawn" 2> /dev/null; } > "$4" ;;
esac`);
  // Turns the "screenshot" (the page, and the text that was drawn) into a picture: a colour made of the text, and below it one made of the page.
  program('sips', 'if [ "$3" = bmp ]; then node "$at/paint.mjs" "$4" "$6"; else cp "${@: -3:1}" "${@: -1}"; fi');
  program('xcodebuild', `echo "$*" >> "$at/calls"; case $* in *testAdd) echo '${JSON.stringify(frames)}' > "$TEST_RUNNER_OUT/frames.json"; echo '${JSON.stringify(below)}' > "$TEST_RUNNER_OUT/page.json" ;;
  *testHome) echo first > "$TEST_RUNNER_OUT/page.png"; [ '${lost}' = true ] || echo first > "$at/place" ;; esac
for name in list-small list-medium tap-1 tap-2 tap-3 home-tinted home-clear; do echo x > "$TEST_RUNNER_OUT/$name.png"; done
case $* in *${breaks || 'nothing'}) printf "Button, 0x1, label: 'Edit'\\n" > "$TEST_RUNNER_OUT/stopped.txt"; echo x > "$TEST_RUNNER_OUT/stopped.png"; exit 65 ;; esac`);
  program('maestro', `case $* in *sign-in.yaml) printf '{"v":1,"mail":"note"}' > "$record" ;; *sign-out.yaml) rm -f "$record" ;; esac`);
  program('xattr', 'echo com.apple.metadata:com_apple_backup_excludeItem');
  for (const file of ['codesign', 'psql']) program(file, 'exit 0');
  // A few states are enough here, or this takes minutes.
  program('node', `case $1 in *records.mjs) '${slashes(process.execPath)}' "$@" 2> /dev/null | grep -E '^(${FEW.join('|')})	' ;; *) exec '${slashes(process.execPath)}' "$@" ;; esac`);
  // Nothing here needs real time.
  program('sleep', 'exit 0');
  writeFileSync(join(at, 'paint.mjs'), `import { createHash } from 'node:crypto'; import { readFileSync, writeFileSync } from 'node:fs';
const [page, ...drawn] = readFileSync(process.argv[2], 'utf8').split('\\n');
const [below, colour] = [page, drawn.join()].map((text) => createHash('sha256').update(text).digest());
const file = Buffer.alloc(54 + 100 * 200 * 4); file.write('BM');
for (const [at, value] of [[10, 54], [14, 40], [18, 100], [22, 200]]) file.writeInt32LE(value, at);
file.writeUInt16LE(32, 28); for (let p = 54; p < file.length; p += 4) (p < 54 + 100 * 80 * 4 ? below : colour).copy(file, p, 0, 3); writeFileSync(process.argv[3], file);`);
  const out = join(at, 'results'), report = join(at, 'report');
  const { status, said } = await new Promise((resolve) => { execFile(bash, ['-c', 'PATH="$(cd "$1" && pwd):$PATH"; shift; exec bash "$@"', '-', slashes(join(at, 'bin')), slashes(join(root, 'tools/widget/home.sh')),
    'PHONE', slashes(join(at, 'Real.app')), slashes(join(at, 'Stand.app')), 'x.xctestrun', slashes(join(at, 'bin/maestro')), slashes(out), slashes(report)],
  { encoding: 'utf8', env: { ...process.env, TRIES: '5', NOTE_BACKEND: slashes(join(at, 'backend')) } }, (error, stdout, stderr) => resolve({ status: error ? error.code : 0, said: stdout + stderr })); });
  const steps = Object.fromEntries((readFileSync(join(out, 'steps.tsv'), 'utf8')).trim().split('\n').map((line) => line.split('\t').slice(0, 2)));
  return { status, steps, said, pictures: readdirSync(report), log: (step) => readFileSync(join(out, 'logs', `${step}.log`), 'utf8'), out };
}
const ALL = ['stand-in', 'drawn', 'added', 'states-light', 'states-dark', 'spoken', 'nobody-signed-in', 'simulator-ready', 'signed-in', 'tapped', 'signed-out-again', 'tinted'];

// On Windows each of them takes most of a minute, so they run side by side.
describe('home.sh', { concurrency: true }, () => {
  test('every step, with drawings that come late', async () => {
    const { status, steps, said, pictures } = await run('late', { late: 2 });
    assert.deepEqual(steps, Object.fromEntries(ALL.map((name) => [name, 'passed'])), said);
    assert.equal(status, 0);
    for (const look of ['light', 'dark']) for (const name of FEW) assert.ok(pictures.includes(`${look}-${name}.jpg`), name);
    const all = pictures.length + records('light').length + records('dark').length - 2 * FEW.length;
    assert.ok(all < 70, `${all} pictures leave too little room below the 80 files of publish.sh`);
    assert.ok(!pictures.some((name) => name.includes('not-drawn')));
  });

  test('a widget that is never drawn again fails every step that looks at it, and soon', async () => {
    const { status, steps, pictures, log } = await run('deaf', { deaf: true });
    assert.equal(status, 1);
    for (const name of ['states-light', 'states-dark', 'nobody-signed-in']) assert.equal(steps[name], 'FAILED', name);
    assert.match(log('states-light'), /did not change/);
    assert.equal(pictures.filter((name) => /^light-.*not-drawn/.test(name)).length, 4, pictures.join());
  });

  test('a picture of another page never counts, not even the first one', async () => {
    const { status, steps, pictures, log } = await run('lost', { lost: true });
    assert.equal(status, 1);
    for (const name of ['states-light', 'states-dark', 'nobody-signed-in']) assert.equal(steps[name], 'FAILED', name);
    assert.match(log('states-light'), /another page/);
    assert.ok(pictures.includes('light-empty-not-drawn.jpg') && !pictures.includes('light-empty.jpg'), pictures.join());
  });

  test('when the page of the widgets is not reached, the step says so', async () => {
    const { steps, pictures, log } = await run('unreached', { breaks: 'testHome' });
    assert.equal(steps['states-light'], 'FAILED');
    assert.match(log('states-light'), /page of the widgets was not reached/);
    assert.ok(pictures.includes('stopped-testHome.jpg') && !pictures.includes('light-empty.jpg'), pictures.join());
  });

  test('a record that the app leaves behind for nobody is a failure', async () => {
    const { steps, log } = await run('left', { breaks: 'clear' });
    assert.equal(steps['nobody-signed-in'], 'FAILED');
    assert.match(log('nobody-signed-in'), /still there/);
  });

  test('without widgets on the home screen nothing else is claimed, and the report tells what was seen instead', async () => {
    const { status, steps, pictures, out } = await run('none', { breaks: 'testAdd' });
    assert.equal(status, 1);
    assert.deepEqual(steps, { 'stand-in': 'passed', drawn: 'passed', added: 'FAILED' });
    assert.ok(pictures.includes('stopped-testAdd.jpg'));
    assert.match(readFileSync(join(out, 'screens/stopped-testAdd.txt'), 'utf8'), /label: 'Edit'/);
  });
});
