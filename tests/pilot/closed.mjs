#!/usr/bin/env node
// What the pilot opens to the network and what it closes again: only its address at home, the download ends by itself, a new start closes the
// doors first, stopping closes every port, nobody else's container is touched. Needs a trial server's name and ports, as in two-people.mjs; starts and stops that server.
import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { networkInterfaces } from 'node:os';
import { resolve } from 'node:path';
import { ask, fingerprint, isOpen, makeAuthority } from '../../tools/pilot/tls.mjs';

const name = process.env.PILOT_NAME;
assert.ok(name && name !== 'the-note-pilot', 'Use a trial server with a name of its own.');
const root = resolve(import.meta.dirname, '../..');
const home = resolve(root, '.pilot', name);
const app = Number(process.env.PILOT_PORT);
const [pages, door, mail] = [app + 1, app + 2, Number(process.env.PILOT_MAIL_PORT)];
const run = (program, args, env) => execFileSync(program, args, { cwd: root, encoding: 'utf8', env: { ...process.env, ...env } });
const pilot = (command, env) => run(process.execPath, ['scripts/pilot.mjs', command], env);
const containers = (own) => {
  const ids = run('docker', ['ps', '-aq', '--no-trunc']).split('\n').filter(Boolean);
  // Without its exit code: somebody else's container may be gone by now, and is left out.
  const lines = spawnSync('docker', ['inspect', '--format', '{{.Name}} {{.Id}} {{.State.Status}} {{.State.StartedAt}}', ...ids], { encoding: 'utf8' }).stdout.trim().split('\n');
  return lines.filter((line) => line.startsWith(`/${name}-`) === own).sort();
};
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

pilot('start');
const stateFile = resolve(home, 'server.json');
const state = JSON.parse(readFileSync(stateFile, 'utf8'));
const appFile = resolve(home, 'www/the-note.apk');
const address = state.address ?? run(process.execPath, ['-e', `
  const s = require('node:dgram').createSocket('udp4'); s.connect(53, '192.0.2.1', () => { console.log(s.address().address); s.close(); })`]).trim();
const all = Object.values(networkInterfaces()).flat().filter((i) => i.family === 'IPv4').map((i) => i.address);
const open = async (host) => (await Promise.all([app, pages, door, mail].map((port) => isOpen(host, port)))).map(Number).join('');

const made = existsSync(appFile);
let others;
try {
  if (!made) {
    writeFileSync(appFile, 'not an app');
    writeFileSync(stateFile, JSON.stringify({ ...state, build: { address, ca: fingerprint(readFileSync(resolve(home, 'ca.crt'))) } }));
  }
  assert.equal(await open(address), '1100', 'the network reaches the app’s door and the policy pages');
  assert.equal(await open('127.0.0.1'), '1001', 'this computer reaches the app’s door and the mailbox');
  for (const ip of all) if (ip !== address && !ip.startsWith('127.')) assert.equal(await open(ip), '0000', `something is open at ${ip}`);
  // A page open in this computer's browser, under a name of its own or from its own origin.
  const box = (headers) => ask(`http://127.0.0.1:${mail}/api/v1/messages`, { headers });
  assert.equal((await box({})).status, 200);
  assert.equal((await box({ host: `localhost:${mail}`, origin: `http://localhost:${mail}` })).status, 200);
  await assert.rejects(box({ host: `evil.example:${mail}` }), 'the mailbox answers under a foreign name');
  assert.equal((await box({ origin: 'http://evil.example' })).status, 403);

  // Somebody in the Wi-Fi uses up the limit that all devices share. That may not stop the server, neither at a look nor at a start.
  let flooding = true;
  let refused = 0;
  const flood = Promise.all(Array.from({ length: 12 }, async () => {
    while (flooding) {
      const reply = await ask(`https://${address}:${app}/auth/v1/verify`, { method: 'POST', body: '{}', ca: readFileSync(resolve(home, 'ca.crt'), 'utf8'), headers: { apikey: state.key } }).catch(() => null);
      if (!reply) await sleep(100);
      else if (reply.status === 429) refused++;
    }
  }));
  try {
    const until = Date.now() + 30_000;
    while (refused === 0) {
      assert.ok(Date.now() < until, 'the limit was not used up within 30 seconds');
      await sleep(50);
    }
    // The limit lets two requests a second through, and now and then those are the pilot's own. Then it has nothing to say.
    let said = false;
    for (const command of ['status', 'start', 'status', 'status', 'status']) {
      if (said && command === 'status') continue;
      const before = refused;
      const run = spawn(process.execPath, ['scripts/pilot.mjs', command], { cwd: root });
      let text = '';
      for (const stream of [run.stdout, run.stderr]) stream.on('data', (part) => { text += part; });
      assert.equal(await new Promise((done) => { run.once('close', done); }), 0, `${command} stopped the server because it was busy: ${text}`);
      assert.ok(refused > before, 'the limit was not used up');
      said ||= /The server is busy/.test(text);
      assert.equal(await open(address), '1100');
    }
    assert.ok(said, 'nobody is told that the server is busy');
  } finally {
    flooding = false;
    await flood;
  }

  // Started again while it runs with a wrong rule: closed before the backup and until the rule is right.
  const sql = (text) => execFileSync('docker', ['exec', '-i', `${name}-db-1`, 'psql', '-X', '-At', '-U', 'postgres'], { input: text, encoding: 'utf8' }).trim();
  sql("update private.settings set registration = 'open'");
  const again = spawn(process.execPath, ['scripts/pilot.mjs', 'start'], { cwd: root, stdio: ['ignore', 'pipe', 'inherit'] });
  let doorThen = null;
  again.stdout.on('data', (part) => { if (doorThen === null && String(part).includes('Backup made')) doorThen = isOpen('127.0.0.1', app); });
  assert.equal(await new Promise((done) => { again.once('exit', done); }), 0);
  assert.equal(await doorThen, false, 'the door was open while the rule was wrong');
  assert.equal(sql('select registration from private.settings'), 'invited');

  pilot('install', { PILOT_DOOR_SECONDS: '20' });
  const start = Date.now();
  assert.equal(await open(address), '1110');
  assert.equal((await ask(`http://${address}:${door}/the-note.apk`, { timeout: 60_000 })).status, 200);
  for (const path of ['/server.json', '/../server.json', '/ca.key', '/auth/v1/verify']) assert.equal((await ask(`http://${address}:${door}${path}`)).status, 404, path);
  while (await isOpen(address, door)) {
    assert.ok(Date.now() - start < 40_000, 'the download did not close by itself');
    await sleep(500);
  }
  assert.equal(await open(address), '1100', 'the app goes on when the download has closed');

  pilot('install');
  assert.equal(await open(address), '1110');
  others = containers(false);
  pilot('stop');
  assert.deepEqual(containers(false), others, 'other containers changed; if somebody else works on this computer now, try again');
  for (const ip of new Set(['127.0.0.1', address, ...all])) assert.equal(await open(ip), '0000', `something is open at ${ip} after stopping`);
  assert.ok(containers(true).every((line) => line.split(' ')[2] === 'exited'), 'a container still runs');

  // The authority the phones trust is never replaced: not when the clock says it is over, not when half of it is missing.
  const files = ['ca.key', 'ca.crt'].map((file) => resolve(home, file));
  const kept = files.map((file) => readFileSync(file, 'utf8'));
  const over = makeAuthority(`The Note pilot ${name}`, Date.now() - 20 * 365 * 86_400_000);
  const tryStart = () => spawnSync(process.execPath, ['scripts/pilot.mjs', 'start'], { cwd: root, encoding: 'utf8' });
  try {
    writeFileSync(files[0], over.key);
    writeFileSync(files[1], over.cert);
    let r = tryStart();
    assert.equal(r.status, 1);
    assert.match(r.stderr, /does not fit today's date/);
    assert.deepEqual(files.map((file) => readFileSync(file, 'utf8')), [over.key, over.cert]);
    rmSync(files[0]);
    r = tryStart();
    assert.equal(r.status, 1);
    assert.equal(existsSync(files[0]), false);
  } finally {
    files.forEach((file, i) => writeFileSync(file, kept[i], { mode: 0o600 }));
  }
} finally {
  if (!made) {
    rmSync(appFile, { force: true });
    writeFileSync(stateFile, JSON.stringify(state, null, 2), { mode: 0o600 });
  }
}
console.log(`Only the two doors at ${address}, the download closed by itself, stopping closed everything, ${others.length} other containers untouched.`);
