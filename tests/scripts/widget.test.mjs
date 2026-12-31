// tools/widget: the pictures of the iPhone widget. A Mac is needed for the real thing, so here everything that belongs to one is a stand-in:
// a home screen that is one colour for each record. It shows that a drawing that comes late is waited for, and that one that never comes is told.
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { execFile, execFileSync, spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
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
// The closed app, `widget`: "never" asks (as with policy .never), "twice" at once, "early" before its time, "again" after the refusal, "beside" its
// look asks for something else, "session" sends one along, "wrong" draws what is not true, "blind" cannot read the key. `app`: "stays" when it is
// ended, "comes" back during a wait, "keyless" gets no key, "unseen" is not among the programs. `left`: seconds until the machine's time is over.
async function run(name, { late = 1, deaf = false, lost = false, breaks = '', widget = '', app = '', left = '', stage = '' } = {}) {
  const at = join(folder, name);
  for (const part of ['bin', 'backend/logs', 'phone/Documents', 'group/Library/Application Support', 'Real.app/PlugIns/MailboxExtension.appex', 'Stand.app', 'backend', 'pg']) mkdirSync(join(at, part), { recursive: true });
  writeFileSync(join(at, 'backend/pgbin'), slashes(join(at, 'bin')));
  const program = (file, text) => writeFileSync(join(at, 'bin', file), `#!/usr/bin/env bash\nat='${slashes(at)}'\nrecord="$at/group/Library/Application Support/mailbox.json"\nask="\${record%mailbox.json}ask.json"\nlook="\${record%mailbox.json}look.json"\ndoor="$at/backend/logs/door.log"\n${text}\n`, { mode: 0o755 });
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
    if [ "$(cat "$at/app")" = Real ]; then
      touch "$at/runs"
      if [ ! -e "$at/session" ]; then [ '${breaks}' = clear ] || rm -f "$record"; exit 0; fi
      # It asks what is new, writes its word anew and says that the widget may ask.
      echo 'POST /rest/v1/rpc/sync_letters' >> "$door"
      printf '{"v":1,"mail":"%s"}' "$(cat "$at/server")" > "$record"; rm -f "$look" "$at/polls"
      [ '${app}' = keyless ] || { touch "$at/key"; echo x > "$ask"; }
      exit 0
    fi
    case $3 in
      keychain) [ '${breaks}' = keychain ] && echo 'FAILED: added -34018' > "$at/phone/Documents/said.txt" || echo fine > "$at/phone/Documents/said.txt" ;;
      look) echo due > "$at/phone/Documents/said.txt"
        [ '${widget}' = blind ] || { echo 'POST /rest/v1/rpc/mailbox_look' >> "$door"; echo '{"v":1,"of":"1","mail":null}' > "$look"; } ;;
      left) echo gone > "$at/phone/Documents/said.txt" ;;
      show) printf '%s' "$4" > "$record"; echo "shown; on the home screen: systemMedium systemSmall" > "$at/phone/Documents/said.txt" ;;
      clear) rm -f "$record" "$look"; echo "cleared; on the home screen: systemMedium systemSmall" > "$at/phone/Documents/said.txt" ;;
      draw) for i in 1 2 3 4 5 6 7 8; do echo x > "$at/phone/Documents/drawn-$i.png"; done; echo drawn > "$at/phone/Documents/said.txt" ;;
    esac ;;
  terminate) [ '${app}' = stays ] || rm -f "$at/runs" ;;
  ui) echo "$4" > "$at/look" ;;
  io)
    wanted="$(cat "$record" "$look" 2> /dev/null; cat "$at/look" 2> /dev/null)"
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
for name in list-small list-medium tap-1 tap-2 tap-3 tap-4 home-tinted home-clear; do echo x > "$TEST_RUNNER_OUT/$name.png"; done
case $* in *${breaks || 'nothing'}) printf "Button, 0x1, label: 'Edit'\\n" > "$TEST_RUNNER_OUT/stopped.txt"; echo x > "$TEST_RUNNER_OUT/stopped.png"; exit 65 ;; esac`);
  program('maestro', `case $* in
  *sign-in.yaml) [ -e "$at/server" ] || echo note > "$at/server"; touch "$at/session" "$at/runs"; printf '{"v":1,"mail":"%s"}' "$(cat "$at/server")" > "$record" ;;
  *sign-out.yaml) rm -f "$record" "$look" "$at/session" "$at/key"; [ '${breaks}' = ask ] || rm -f "$ask" ;;
esac`);
  program('psql', `case $* in
  *'select count'*) [ -e "$at/key" ] && echo 1 || echo 0 ;;
  *letter.sql) echo note_question > "$at/server" ;;
  *'delete from auth.sessions'*) rm -f "$at/session" "$at/key" ;;
esac`);
  program('curl', `case $* in */cut) touch "$at/cut" ;; */open) rm -f "$at/cut" ;; esac`);
  // Every reading of the clock takes five seconds.
  program('date', `t=$(($(cat "$at/clock" 2> /dev/null || '${slashes(process.execPath)}' -p 'Math.floor(Date.now() / 1000)') + 5)); echo "$t" | tee "$at/clock"`);
  // The list of programs is what home.sh reads while it waits, so here the widget has its time: it asks at the 70th reading, 350 s after the last word.
  program('ps', `
echo '/usr/bin/bash /x/build/Real.app stays out of it'
echo '/x/Containers/Bundle/Application/1/Real.app/PlugIns/MailboxExtension.appex/MailboxExtension'
polls=$(($(cat "$at/polls" 2> /dev/null || echo 0) + 1)); echo "$polls" > "$at/polls"
if [ ! -e "$at/runs" ] && [ -e "$ask" ] && [ '${widget}' != never ]; then
  due=70; [ '${widget}' = early ] && due=12
  if [ "$polls" -ge 30 ] && [ '${app}' = comes ]; then touch "$at/runs"; fi
  if [ "$polls" -ge "$due" ]; then
    echo 0 > "$at/polls"
    line='POST /rest/v1/rpc/mailbox_look'; [ '${widget}' = session ] && line="$line with a session"
    if [ -e "$at/cut" ]; then echo "cut $line" >> "$door"
    else
      echo "$line" >> "$door"
      [ '${widget}' = twice ] && echo "$line" >> "$door"
      [ '${widget}' = beside ] && echo 'POST /rest/v1/rpc/sync_letters' >> "$door"
      if [ -e "$at/session" ]; then said='"'$(cat "$at/server")'"'; [ '${widget}' = wrong ] && said='"everything"'
      else said=null; [ '${widget}' = again ] || rm -f "$ask"; fi
      printf '{"v":1,"of":"1","mail":%s}' "$said" > "$look"
    fi
  fi
fi
[ -e "$at/runs" ] && [ '${app}' != unseen ] && echo '/x/Containers/Bundle/Application/1/Real.app/Real'
exit 0`);
  program('xattr', 'echo com.apple.metadata:com_apple_backup_excludeItem');
  program('codesign', 'exit 0');
  writeFileSync(join(at, 'backend/logs/door.log'), 'POST /auth/v1/otp\n');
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
  { encoding: 'utf8', env: { ...process.env, TRIES: '5', MAILBOX_LOOK_MINUTES: '5', STAGE: stage, ...(left && { UNTIL: String(Math.floor(Date.now() / 1000) + left) }), NOTE_BACKEND: slashes(join(at, 'backend')) } }, (error, stdout, stderr) => resolve({ status: error ? error.code : 0, said: stdout + stderr })); });
  const steps = Object.fromEntries((readFileSync(join(out, 'steps.tsv'), 'utf8')).trim().split('\n').map((line) => line.split('\t').slice(0, 2)));
  return { status, steps, said, pictures: readdirSync(report), log: (step) => readFileSync(join(out, 'logs', `${step}.log`), 'utf8'), out };
}
const PICTURES = ['stand-in', 'keychain', 'drawn', 'added', 'reload-light', 'reload-dark', 'spoken', 'tinted'];
const APP = ['stand-in', 'keychain', 'added', 'reload-with-made-up-key', 'nobody-signed-in', 'simulator-ready', 'signed-in', 'tapped', 'scheduled-new-letter',
  'scheduled-without-connection', 'signed-out-again'];
const ENDED = ['stand-in', 'keychain', 'added', 'reload-with-made-up-key', 'the-app', 'simulator-ready', 'signed-in', 'scheduled-session-ended', 'scheduled-silence'];

// On Windows each of them takes most of a minute, so they run side by side.
describe('home.sh', { concurrency: true }, () => {
  test('every step of every stage, with drawings that come late', async () => {
    const stages = { pictures: PICTURES, app: APP, ended: ENDED };
    const all = await Promise.all(Object.keys(stages).map((stage) => run(`late-${stage}`, { late: 2, stage })));
    for (const [i, [stage, names]] of Object.entries(stages).entries()) {
      const { status, steps, said } = all[i];
      assert.deepEqual(steps, Object.fromEntries(names.map((name) => [name, 'passed'])), `${stage} ${said}`);
      assert.deepEqual(Object.keys(steps), names);
      assert.equal(status, 0);
    }
    const pictures = all.flatMap((one) => one.pictures);
    for (const look of ['light', 'dark']) for (const name of FEW) assert.ok(pictures.includes(`${look}-${name}.jpg`), name);
    for (const name of ['app-4-tap-4', 'look-1-before', 'look-2-changed-by-itself', 'look-3-no-connection', 'look-5-session-ended']) assert.ok(pictures.includes(`${name}.jpg`), name);
    const count = pictures.length + records('light').length + records('dark').length - 2 * FEW.length;
    assert.ok(count < 75, `${count} pictures leave too little room below the 80 files of publish.sh`);
    assert.ok(!pictures.some((name) => /not-drawn|different/.test(name)));
    // What the report tells about the closed app.
    const told = readFileSync(join(all[1].out, 'screens/scheduled-looks-of-the-closed-app.txt'), 'utf8');
    assert.match(told, /New letter: the widget asked by itself \d+ s after that, \d+ s after the last word it had; planned: 300 or later/);
    assert.match(told, /never among them/);
    assert.match(told, /requests: 1 POST \/rest\/v1\/rpc\/mailbox_look\n/);
    assert.match(told, /requests: 1 cut POST/);
  });

  test('a widget that is never drawn again fails every step that looks at it, and soon', async () => {
    const { status, steps, pictures, log } = await run('deaf', { deaf: true, stage: 'pictures' });
    assert.equal(status, 1);
    for (const name of ['reload-light', 'reload-dark']) assert.equal(steps[name], 'FAILED', name);
    assert.match(log('reload-light'), /did not change/);
    assert.equal(pictures.filter((name) => /^light-.*not-drawn/.test(name)).length, 4, pictures.join());
  });

  test('a picture of another page never counts, not even the first one', async () => {
    const { status, steps, pictures, log } = await run('lost', { lost: true, stage: 'pictures' });
    assert.equal(status, 1);
    for (const name of ['reload-light', 'reload-dark']) assert.equal(steps[name], 'FAILED', name);
    assert.match(log('reload-light'), /another page/);
    assert.ok(pictures.includes('light-empty-not-drawn.jpg') && !pictures.includes('light-empty.jpg'), pictures.join());
  });

  test('when the page of the widgets is not reached, the step says so', async () => {
    const { steps, pictures, log } = await run('unreached', { breaks: 'testHome', stage: 'pictures' });
    assert.equal(steps['reload-light'], 'FAILED');
    assert.match(log('reload-light'), /page of the widgets was not reached/);
    assert.ok(pictures.includes('stopped-testHome.jpg') && !pictures.includes('light-empty.jpg'), pictures.join());
  });

  test('a record that the app leaves behind for nobody is a failure', async () => {
    const { steps, log } = await run('left', { breaks: 'clear', stage: 'app' });
    assert.equal(steps['nobody-signed-in'], 'FAILED');
    assert.match(log('nobody-signed-in'), /still there/);
  });

  test('without widgets on the home screen nothing else is claimed, and the report tells what was seen instead', async () => {
    const { status, steps, pictures, out } = await run('none', { breaks: 'testAdd' });
    assert.equal(status, 1);
    assert.deepEqual(steps, { 'stand-in': 'passed', keychain: 'passed', drawn: 'passed', added: 'FAILED' });
    assert.ok(pictures.includes('stopped-testAdd.jpg'));
    assert.match(readFileSync(join(out, 'screens/stopped-testAdd.txt'), 'utf8'), /label: 'Edit'/);
  });

  test('without the shared Keychain it ends at once', async () => {
    const { status, steps, log } = await run('keychain', { breaks: 'keychain', stage: 'app' });
    assert.equal(status, 1);
    assert.deepEqual(steps, { 'stand-in': 'passed', keychain: 'FAILED' });
    assert.match(log('keychain'), /-34018/);
  });

  test('a widget that cannot read the key is found out before anybody signs in', async () => {
    const { status, steps, log } = await run('blind', { widget: 'blind', stage: 'ended' });
    assert.equal(status, 1);
    assert.deepEqual(steps, { 'stand-in': 'passed', keychain: 'passed', added: 'passed', 'reload-with-made-up-key': 'FAILED', 'the-app': 'passed', 'the-real-app': 'NOT RUN' });
    assert.match(log('reload-with-made-up-key'), /did not ask/);
  });

  // What breaks, the step that has to notice, what it says.
  for (const [title, how, step, words] of [
    ['a widget that never asks', { widget: 'never' }, 'scheduled-new-letter', /no look of the widget after 15\d\d s/],
    ['a look before its time, which something else must have caused', { widget: 'early' }, 'scheduled-new-letter', /too early/],
    ['a look for each size', { widget: 'twice' }, 'scheduled-new-letter', /More than one request/],
    ['another request beside the look', { widget: 'beside' }, 'scheduled-new-letter', /something else/],
    ['a look that sends a session along', { widget: 'session' }, 'scheduled-new-letter', /something else/],
    ['a picture that is not true', { widget: 'wrong' }, 'scheduled-new-letter', /should say note_question/],
    ['an app that does not end', { app: 'stays' }, 'scheduled-new-letter', /does not end/],
    ['an app that starts again while the widget should be alone', { app: 'comes' }, 'scheduled-new-letter', /was started meanwhile/],
    ['an app that would not be seen if it ran', { app: 'unseen' }, 'scheduled-new-letter', /not among the programs/],
    ['an app that gets no key', { app: 'keyless' }, 'scheduled-new-letter', /Not ready: 0 keys/],
    ['a leave to ask that stays after signing out', { breaks: 'ask' }, 'signed-out-again', /ask\.json is still there/],
    ['a widget that asks again after the refusal', { widget: 'again' }, 'scheduled-silence', /asked again/],
  ]) {
    test(title, async () => {
      const names = step === 'scheduled-silence' ? ENDED : APP;
      const { status, steps, log } = await run(`closed-${Object.values(how)[0]}`, { ...how, stage: names === ENDED ? 'ended' : 'app' });
      assert.equal(status, 1);
      assert.equal(steps[step], 'FAILED', JSON.stringify(steps));
      assert.match(log(step), words);
      for (const before of names.slice(0, names.indexOf(step))) assert.equal(steps[before], 'passed', before);
      if (step === 'scheduled-new-letter') assert.equal(steps['scheduled-without-connection'], 'NOT RUN');
    });
  }

  test('when the time of the machine is over, nothing begins, nothing is called passed, and the run fails', async () => {
    const { status, steps } = await run('over', { left: 1 });
    assert.equal(status, 1);
    assert.deepEqual(steps, { 'stand-in': 'NOT RUN' });
  });
});

test('one report of all machines names the one that never came, and no picture gets lost', () => {
  const at = join(folder, 'together');
  for (const [name, files] of [['build', []], ['app', ['01-step.jpg', 'look-1.jpg']], ['ended', ['01-step.jpg', 'look-1.jpg']]]) {
    mkdirSync(join(at, `report-${name}`), { recursive: true });
    for (const file of [...files, 'report.txt']) writeFileSync(join(at, `report-${name}`, file), `${name} ${file}\n`);
  }
  execFileSync(bash, [slashes(join(root, 'tools/ios/together.sh')), slashes(at), slashes(join(at, 'all')), '["pictures","app","ended"]']);
  assert.deepEqual(readdirSync(join(at, 'all')).sort(), ['app-01-step.jpg', 'ended-01-step.jpg', 'ended-look-1.jpg', 'look-1.jpg', 'report.txt']);
  const text = readFileSync(join(at, 'all/report.txt'), 'utf8');
  assert.match(text, /^#{8} build\nbuild report.txt\n#{8} pictures\nNO REPORT[^\n]*\n\n#{8} app\napp report.txt\n#{8} ended\n/);
});

// The front door as home.sh reads it: one line for each request, whatever comes with it.
test('the door tells what was asked and never what was in it', { timeout: 30_000 }, async () => {
  const free = () => new Promise((done) => { const one = createServer().listen(0, '127.0.0.1', () => { const { port } = one.address(); one.close(() => done(port)); }); });
  const [DOOR_PORT, CONTROL_PORT] = [await free(), await free()];
  let heard;
  const rest = createServer((ask, reply) => { heard = ask.headers; ask.resume(); reply.end('{"mail":null}'); });
  await new Promise((done) => { rest.listen(0, '127.0.0.1', done); });
  const door = spawn(process.execPath, [join(root, 'tools/ios/door.mjs')], {
    env: { ...process.env, DOOR_PORT, CONTROL_PORT, REST_PORT: rest.address().port, AUTH_PORT: 1, PUBLIC_KEY: 'sb_publishable_try', GOTRUE_JWT_SECRET: 'made-up' },
  });
  let told = '';
  for (const from of [door.stdout, door.stderr]) from.on('data', (text) => { told += text; });
  try {
    const control = (name) => fetch(`http://127.0.0.1:${CONTROL_PORT}/${name}`);
    for (let i = 0; ; i++) { try { await control('health'); break; } catch (error) { if (i > 100) throw error; await new Promise((done) => { setTimeout(done, 100); }); } }
    await control('open');
    const secret = 'ab'.repeat(32);
    const ask = (more = {}, query = '', name = 'mailbox_look', apikey = 'sb_publishable_try') => fetch(`http://127.0.0.1:${DOOR_PORT}/rest/v1/rpc/${name}${query}`, {
      method: 'POST', body: JSON.stringify({ p_key: secret }), headers: { apikey, 'content-type': 'application/json', ...more },
    });
    assert.deepEqual(await (await ask()).json(), { mail: null });
    // Nobody signed in: the server is told that it is a visitor.
    assert.equal(JSON.parse(Buffer.from(heard.authorization.split('.')[1], 'base64url')).role, 'anon');
    await ask({ authorization: `Bearer ${secret}` });
    await ask({ cookie: secret }, `?p_key=${secret}`);
    await ask({}, '', 'mailbox_look', 'wrong');
    await ask({}, '', `${secret}-`);
    await control('cut');
    await assert.rejects(ask());
    await control('open');
    await ask({}, '', 'my_status');
    const look = 'POST /rest/v1/rpc/mailbox_look';
    assert.deepEqual(told.trim().split(/\r?\n/), [look, `${look} with a session`, `${look} with a query with a cookie`, 'refused 401', 'refused 404', `cut ${look}`, 'POST /rest/v1/rpc/my_status']);
    assert.ok(!told.includes(secret));
  } finally {
    door.kill();
    rest.close();
  }
});
