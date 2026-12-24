// What people read when a backup cannot even be tried. Restoring itself: node scripts/restore-check.mjs --exercise
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test } from 'node:test';
import { imagesFor, lostText, otherRules } from '../../scripts/backup.mjs';

const scripts = resolve(import.meta.dirname, '../../scripts');
const run = (script, args, env = {}) => {
  const { stderr, status } = spawnSync(process.execPath, [join(scripts, script), ...args], { encoding: 'utf8', env: { ...process.env, ...env } });
  return `${status} ${stderr}`;
};
function folder(t, manifest) {
  const path = mkdtempSync(join(tmpdir(), 'the-note-restore-'));
  t.after(() => rmSync(path, { recursive: true, force: true }));
  const data = 'letters';
  writeFileSync(join(path, 'data.dump'), data);
  if (manifest) writeFileSync(join(path, 'manifest.json'), JSON.stringify({ bytes: data.length, sha256: createHash('sha256').update(data).digest('hex'), tables: {}, ...manifest }));
  return path;
}
const nowhere = { db: 'the-note.invalid/postgres:1', auth: 'the-note.invalid/gotrue:1' };
const cli = spawnSync('docker', ['--version']).status === 0;
const daemon = cli && spawnSync('docker', ['version']).status === 0;

test('without Docker, or with Docker stopped, it says so', (t) => {
  const path = folder(t, { images: nowhere });
  // On Windows the variable may be called Path.
  const none = Object.fromEntries(Object.keys(process.env).filter((k) => k.toUpperCase() === 'PATH').map((k) => [k, path]));
  const stopped = { DOCKER_HOST: 'tcp://127.0.0.1:1', DOCKER_CONTEXT: '' };
  for (const [script, ...args] of [['restore-check.mjs', path], ['backup.mjs', 'check', path], ['backup.mjs', 'restore', path, '--container', 'x'], ['backup.mjs', 'ids', '--out', path]]) {
    assert.match(run(script, args, none), /^1 F\w+: Docker is not installed/i);
    if (cli) assert.match(run(script, args, stopped), /^1 F\w+: Docker is installed but not running/i);
  }
});

test('an image that cannot be had, a missing container and a folder without a backup are named', { skip: !daemon && 'Docker is not running' }, (t) => {
  const path = folder(t, { images: nowhere });
  assert.match(run('restore-check.mjs', [path]), /The image the-note\.invalid\/postgres:1 is not on this computer and could not be downloaded/);
  assert.match(run('backup.mjs', ['check', path]), /The image the-note\.invalid\/postgres:1 /);
  assert.match(run('backup.mjs', ['restore', path, '--container', 'the-note-nowhere']), /There is no container named the-note-nowhere/);
  assert.match(run('restore-check.mjs', [folder(t)]), /is not a backup/);
});

test('after a total loss there may be no id list; everybody is signed out all the same', (t) => {
  const path = folder(t, { made_at: '2026-01-01T00:00:00.000Z' });
  const { stdout, stderr, status } = spawnSync(process.execPath, [join(scripts, 'backup.mjs'), 'after-restore', path], { encoding: 'utf8' });
  assert.equal(status, 0);
  assert.match(stderr, /whoever left after 2026-01-01T00:00:00.000Z is back/);
  assert.match(stdout, /delete from auth\.sessions;/);
  assert.doesNotMatch(stdout, /delete_account\('/);
});

test('the versions come from the backup; one that names none gets the pilot\'s', async () => {
  assert.deepEqual(await imagesFor({ images: nowhere }), nowhere);
  const pilot = await imagesFor({});
  assert.match(pilot.db, /\/postgres:17\./);
  assert.match(pilot.auth, /\/gotrue:v2\./);
  assert.deepEqual(await imagesFor({ images: { db: nowhere.db, auth: null } }), { db: nowhere.db, auth: pilot.auth });
});

test('a server with other migrations than the backup: what to do, in plain words', () => {
  const manifest = { made_at: '2026-01-01T00:00:00.000Z', migrations: ['1', '2'] };
  assert.equal(otherRules(manifest, ['1', '2']), null);
  assert.equal(otherRules(manifest, null), null);
  assert.equal(otherRules({ ...manifest, migrations: null }, ['1']), null);
  const newer = otherRules(manifest, ['1', '2', '3'], ['column private.letters.mood: not in the backup']);
  assert.match(newer, /^Nothing was loaded; the backup is fine\. This server is newer[^]*\n {2}3\n[^]*--accept-newer[^]*column private\.letters\.mood\.$/);
  assert.match(newer, /Only if you know that these files add no rows to existing tables, fill no columns and change no existing rows/);
  const risky = otherRules(manifest, ['1', '2', '3'], [], { rows: ['private.rate_limits'], columns: ['private.letters.mood'] });
  assert.match(risky, /Rather not here: private\.rate_limits already holds other rows[^]*whether they fill these new columns: private\.letters\.mood/);
  // A filled table that refers to an old one would stop the loading half-way.
  const linked = otherRules(manifest, ['1', '2', '3'], [], { links: [{ from: 'private.moods', to: 'private.rate_limits' }] });
  assert.match(linked, /Take the first way:[^]*cannot be used here: these files filled private\.moods, which refers to private\.rate_limits/);
  assert.doesNotMatch(linked, /repeat this command with --accept-newer/);
  // Nor can the data of something that the newer files removed be loaded.
  const removed = otherRules(manifest, ['1', '2', '3'], [], { dropped: ['private.moods.mood', 'private.letters.mood'] });
  assert.match(removed, /Take the first way:[^]*cannot be used here: these files removed private\.moods\.mood, private\.letters\.mood, and the backup still has/);
  assert.doesNotMatch(removed, /repeat this command with --accept-newer/);
  // Lacking one cannot be accepted.
  for (const have of [['1'], ['1', '3']]) {
    const older = otherRules(manifest, have);
    assert.match(older, /^Nothing was loaded; the backup is fine\. This server is too old[^]*\n {2}2\n/);
    assert.doesNotMatch(older, /accept-newer/);
  }
});

test('what a newer server lost by loading a backup is said, and nothing when nothing was', () => {
  assert.equal(lostText({ rows: [], columns: [] }), '');
  const text = lostText({ rows: ['private.rate_limits (1)'], columns: ['private.letters.mood'] });
  assert.match(text, /WARNING[^]*gone[^]*private\.rate_limits \(1\)\n[^]*private\.letters\.mood\n[^]*let nobody in/);
});
