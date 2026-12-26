// What the pilot's commands do without a server: what `erase` keeps, and what `stop` says while Docker is off. Needs no Docker.
//   node --test "tests/pilot/*.test.mjs"
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { join, resolve } from 'node:path';
import { test } from 'node:test';

const root = resolve(import.meta.dirname, '../..');
const name = `the-note-nothing-${process.pid}`;
/** A pilot of its own that never had a server. No Docker answers at that address. */
function pilot(t, files) {
  const home = join(root, '.pilot', name);
  mkdirSync(home, { recursive: true });
  t.after(() => rmSync(home, { recursive: true, force: true }));
  for (const [file, text] of Object.entries(files)) writeFileSync(join(home, file), text);
  const run = (...args) => {
    const r = spawnSync(process.execPath, ['scripts/pilot.mjs', ...args], { cwd: root, encoding: 'utf8', env: { ...process.env, PILOT_NAME: name, DOCKER_HOST: 'tcp://127.0.0.1:1' } });
    return r.stdout + r.stderr;
  };
  return { home, run };
}

test('erase keeps what opens the kept backups and what signs the next app, and nothing else', (t) => {
  const kept = ['app.p12', 'app.pass', 'backup-settings.json', 'backup-status.json', 'backup.key'];
  const { home, run } = pilot(t, Object.fromEntries([...kept, 'ca.key', 'ca.crt', 'build.log'].map((file) => [file, '{}'])));
  assert.match(run('erase'), /add --yes/);
  assert.equal(readdirSync(home).length, 8);
  assert.match(run('erase', '--yes'), /the backups with their key/);
  assert.deepEqual(readdirSync(home).sort(), kept);
});

test('no container gets the whole folder with the secrets', () => {
  // Read, not run: signing needs the image of the Android build.
  const mounts = [...readFileSync(join(root, 'scripts/pilot.mjs'), 'utf8').matchAll(/'-v', `(.*?):\//g)].map(([, from]) => from);
  assert.deepEqual(mounts, ["${join(root, 'dist')}", '${keyFile}', '${www}']);
});

test('the browser preview opens on the one port the server accepts', () => {
  const [, port] = /const WEB_PORT = (\d+);/.exec(readFileSync(join(root, 'scripts/pilot.mjs'), 'utf8'));
  const accepted = /map \$http_origin \$origin \{(.*)\}/.exec(readFileSync(join(root, 'tools/pilot/gateway.conf'), 'utf8'))[1];
  assert.equal(accepted.trim(), `default ""; "http://localhost:${port}" $http_origin;`);
});

test('the browser preview does not start while its port is taken', async (t) => {
  const { run } = pilot(t, {});
  const other = createServer();
  t.after(() => other.close());
  other.listen(8090, '::');
  // Taken already, by a preview that is open: just as good.
  await Promise.race([once(other, 'listening'), once(other, 'error')]).catch((e) => assert.equal(e.code, 'EADDRINUSE'));
  assert.match(run('browser'), /needs port 8090, and a program on this computer already uses it/);
});

test('stopping while Docker is off says whether the server could come back by itself', (t) => {
  const { home, run } = pilot(t, { 'server.json': '{"startedByHand":true}' });
  assert.match(run('stop'), /Docker is not running[^]*does not come back/);
  writeFileSync(join(home, 'server.json'), '{}');
  assert.match(run('stop'), /Docker is not running[^]*ATTENTION[^]*could come back/);
});
