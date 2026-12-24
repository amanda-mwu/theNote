// What scripts/backup.mjs removes, and what happens when it cannot. Needs no server: the new backup is written by hand,
// in the form from before the encryption, which must stay removable. The encrypted form: encryption.test.mjs
//   node --test "tests/scripts/*.test.mjs"
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { after, test } from 'node:test';
import { backup } from '../../scripts/backup.mjs';

process.env.PILOT_SECRETS = mkdtempSync(join(tmpdir(), 'the-note-secrets-'));
after(() => rmSync(process.env.PILOT_SECRETS, { recursive: true, force: true }));

const nameAt = (days) => new Date(Date.now() - days * 86_400_000).toISOString().replace(/[:.]/g, '-');
function write(path, days, key = 'ours') {
  const manifest = { made_at: new Date(Date.now() - days * 86_400_000).toISOString(), key_id: key, sha256: 'x', tables: {} };
  mkdirSync(path);
  writeFileSync(join(path, 'data.dump'), 'letters');
  writeFileSync(join(path, 'manifest.json'), JSON.stringify(manifest));
  return manifest;
}
/** A folder with backups of these ages in days, and a way to make the next one. */
function folder(t, ages) {
  const out = mkdtempSync(join(tmpdir(), 'the-note-backups-'));
  t.after(() => rmSync(out, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }));
  const names = ages.map((days) => { const name = nameAt(days); write(join(out, name), days); return name; });
  const warnings = [];
  const next = async (options) => basename(await backup({ out, make: async (_, path) => write(path, 0), warn: (text) => { if (!/not encrypted|Without the key/.test(text)) warnings.push(text); }, ...options }));
  const list = () => readdirSync(out).sort();
  return { out, names, warnings, next, list };
}
const complete = (path) => readdirSync(path).sort().join() === 'data.dump,manifest.json' && JSON.parse(readFileSync(join(path, 'manifest.json'), 'utf8')).key_id === 'ours';

test('by age and by number, never the new one', async (t) => {
  const { names, next, list, warnings } = folder(t, [9, 8, 6, 5, 4]);
  const first = await next({ days: 7 });
  assert.deepEqual(list(), [...names.slice(2), first].sort());
  const second = await next({ keep: 3 });
  assert.deepEqual(list(), [names[4], first, second].sort());
  const third = await next({ keep: 1 });
  assert.deepEqual(list(), [third]);
  assert.deepEqual(warnings, []);
});

test('the new backup stays, even when the clock was once ahead', async (t) => {
  const { next, list } = folder(t, [-3]);
  assert.ok(list().length === 1);
  const made = await next({ keep: 1 });
  assert.deepEqual(list(), [made]);
});

test('without tables on the server, or when making one fails, nothing is removed', async (t) => {
  const { names, list, out } = folder(t, [9]);
  assert.equal(await backup({ out, days: 7, make: async () => null }), null);
  await assert.rejects(backup({ out, days: 7, make: async () => { throw new Error('no server'); } }), /no server/);
  assert.deepEqual(list(), names);
});

test('half-made backups go once they are old; what is not ours stays', async (t) => {
  const { out, next, list } = folder(t, []);
  const put = (name, files) => { mkdirSync(join(out, name)); for (const [f, text] of Object.entries(files)) writeFileSync(join(out, name, f), text); return name; };
  put(nameAt(30), { 'data.dump': 'half' });
  put(nameAt(29), { 'data.dump': 'half', 'manifest.json': '{"made_at": "20' });
  const stay = [
    put(nameAt(1), { 'data.dump': 'perhaps still being written' }),
    put(nameAt(28), { 'data.dump': 'half', 'note.txt': 'mine' }),
    put(nameAt(27), { 'note.txt': 'mine' }),
    put(nameAt(26), {}),
    put('holiday', { 'data.dump': 'photos' }),
    put('deleted-photos', { 'data.dump': 'photos' }),
  ];
  const other = nameAt(25); write(join(out, other), 25, 'another server');
  writeFileSync(join(out, `ids-${nameAt(20)}.json`), '{}');
  const before = list();
  const made = await next({ keep: 1, days: 7 });
  assert.deepEqual(list(), [...before.slice(2), made].sort());
  for (const name of [...stay, other]) assert.ok(list().includes(name), name);
  assert.deepEqual(readdirSync(join(out, stay[1])).sort(), ['data.dump', 'note.txt']);
});

test('something added to an old backup stays, the letters do not', async (t) => {
  const { out, names, next, list } = folder(t, [9]);
  writeFileSync(join(out, names[0], 'note.txt'), 'mine');
  const made = await next({ days: 7 });
  assert.deepEqual(list(), [made, `deleted-${names[0]}`]);
  assert.deepEqual(readdirSync(join(out, `deleted-${names[0]}`)), ['note.txt']);
});

/** Keeps a folder from being deleted: Windows refuses while a program works in it, other systems when it is read-only. */
async function hold(path) {
  if (process.platform !== 'win32') { chmodSync(path, 0o500); return async (now) => chmodSync(now, 0o700); }
  const p = spawn(process.execPath, ['-e', 'console.log("ready"); setTimeout(() => {}, 60000)'], { cwd: path, stdio: ['ignore', 'pipe', 'ignore'] });
  await new Promise((done) => p.stdout.once('data', done));
  return () => new Promise((done) => { p.on('close', done); p.kill(); });
}

test('an old backup that cannot be removed costs neither the new one nor a warning, and goes next time', { skip: process.getuid?.() === 0 && 'root may delete anything' }, async (t) => {
  const { out, names, next, list, warnings } = folder(t, [9, 8]);
  const release = await hold(join(out, names[0]));
  let made;
  try {
    made = await next({ days: 7 });
  } finally {
    await release(join(out, list().find((n) => n.endsWith(names[0]))));
  }
  assert.ok(complete(join(out, made)));
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], new RegExp(`${names[0]}.*next backup`));
  assert.ok(!list().some((n) => n.endsWith(names[1])), 'the others are still removed');
  // Whatever is called a backup is one.
  for (const name of list().filter((n) => /^\d/.test(n))) assert.ok(complete(join(out, name)), name);
  const last = await next({ days: 7 });
  assert.deepEqual(list(), [made, last].sort());
  assert.equal(warnings.length, 1);
});
