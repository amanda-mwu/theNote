// Encrypted backups, their key, the copy in another place, the daily run and what people are told. Needs no server: the "database" is a text.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { appendFileSync, chmodSync, copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, statSync, truncateSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { test } from 'node:test';
import { afterRestoreSql, backup, checkBackup, encryptOld, leftSince, readManifest, writeBackup } from '../../scripts/backup.mjs';
import { OLD_DAYS, backupNotice, load, reason, record, refuseKeyPlace, refusePlace, save } from '../../scripts/backup-care.mjs';
import { SEGMENT, decrypt, encrypt, homeOf, keyText, newKey, parseKey, readKey, writeKey } from '../../scripts/backup-crypto.mjs';
import { run, taskText } from '../../scripts/auto-backup.mjs';

const DAY = 86_400_000;
const CONTAINER = 'trial-db-1';
const LETTER = 'Walk to the lake on the first frozen morning.';
const scripts = resolve(import.meta.dirname, '../../scripts');
const nameAt = (time) => new Date(time).toISOString().replace(/[:.]/g, '-');

/** A place of its own for secrets, backups and copies. */
function place(t) {
  const base = realpathSync.native(mkdtempSync(join(tmpdir(), 'the-note-sealed-')));
  process.env.PILOT_SECRETS = join(base, 'secrets');
  t.after(() => rmSync(base, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }));
  const [out, away] = [join(base, 'backups'), join(base, 'usb')];
  mkdirSync(away);
  const said = [];
  const options = { container: CONTAINER, out, warn: (text) => said.push(text) };
  const home = homeOf(CONTAINER);
  return { base, out, away, home, said, options, keyFile: join(home, 'backup.key'), list: (at = out) => readdirSync(at).filter((n) => n !== '.gitignore').sort(),
    next: (more) => backup({ ...options, make: maker(), ...more }) };
}
/** Writes a real encrypted backup of a made-up database: letters that fill several segments. */
const maker = ({ at = Date.now(), server = 'ours', parts = 40, broken } = {}) => async (_, path, key) => {
  const manifest = { made_at: new Date(at).toISOString(), key_id: server, users: [], tables: { 'private.settings': { rows: 1 } } };
  await writeBackup(path, key, manifest, async (to) => {
    await pipeline(Readable.from((function* letters() {
      for (let i = 0; i < parts; i += 1) { if (broken === i) throw new Error('docker exec failed'); yield Buffer.from(LETTER.repeat(1500)); }
    })()), to);
  });
  const problems = await checkBackup(path, null, key);
  if (problems.length) throw new Error(problems.join());
  return manifest;
};
const all = (path) => (existsSync(path) ? readdirSync(path, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => join(e.parentPath, e.name)) : []);
const readable = (path) => all(path).filter((f) => ['utf8', 'utf16le', 'hex', 'base64'].some((c) => readFileSync(f).includes(Buffer.from(LETTER.slice(0, 24)).toString(c)))
  || readFileSync(f).includes(LETTER.slice(0, 24)));

const through = async (data, stream) => {
  const parts = [];
  await pipeline(Readable.from([data]), stream, async (from) => { for await (const p of from) parts.push(p); });
  return Buffer.concat(parts);
};
const damaged = /damaged/;

test('every length around the segments comes back, and every change is refused', async () => {
  const key = newKey();
  const first = SEGMENT - 16 - 40;
  for (const length of [0, 1, first - 1, first, first + 1, first + SEGMENT - 16, first + SEGMENT - 15, 3 * SEGMENT]) {
    const data = randomBytes(length);
    const sealed = await through(data, encrypt(key, 'a'));
    assert.equal(sealed.length, length + 40 + 16 * Math.max(1, Math.ceil((length + 40) / (SEGMENT - 16))), `size for ${length}`);
    assert.ok((await through(sealed, decrypt(key, 'a'))).equals(data), `length ${length}`);
    await assert.rejects(through(sealed.subarray(0, -1), decrypt(key, 'a')), damaged);
    await assert.rejects(through(Buffer.concat([sealed, Buffer.of(0)]), decrypt(key, 'a')), damaged);
  }
  const sealed = await through(randomBytes(3 * SEGMENT), encrypt(key, 'a'));
  const segment = (n) => sealed.subarray(n * SEGMENT, (n + 1) * SEGMENT);
  const changed = (at) => { const c = Buffer.from(sealed); c[at] ^= 1; return c; };
  for (const [what, data] of Object.entries({
    'the head': changed(0), 'the salt': changed(5), 'the nonce': changed(35), 'the text': changed(SEGMENT + 9), 'the last tag': changed(sealed.length - 1),
    'cut between segments': sealed.subarray(0, 2 * SEGMENT), 'segments swapped': Buffer.concat([segment(0), segment(2), segment(1), segment(3)]),
    'a segment left out': Buffer.concat([segment(0), segment(2), segment(3)]), 'a segment twice': Buffer.concat([segment(0), segment(1), segment(1), segment(2), segment(3)]),
    'only the head': sealed.subarray(0, 40), 'less than the head': sealed.subarray(0, 10), nothing: Buffer.alloc(0),
  })) await assert.rejects(through(data, decrypt(key, 'a')), damaged, what);
  await assert.rejects(through(sealed, decrypt(key, 'b')), damaged, 'another file\'s place');
  await assert.rejects(through(sealed, decrypt(newKey(), 'a')), damaged, 'another key');
  // Never the same key and nonce twice.
  assert.notDeepEqual((await through(Buffer.alloc(9), encrypt(key, 'a'))).subarray(0, 40), (await through(Buffer.alloc(9), encrypt(key, 'a'))).subarray(0, 40));
});

test('a backup holds nothing readable, and comes back whole', async (t) => {
  const p = place(t);
  const path = await p.next();
  assert.deepEqual(readdirSync(path).sort(), ['about.json', 'data.enc', 'manifest.enc']);
  assert.ok(statSync(join(path, 'data.enc')).size > 2 * SEGMENT);
  assert.deepEqual(readable(p.base), []);
  assert.deepEqual(await checkBackup(path), []);
  assert.equal((await readManifest(path)).sha256, createHash('sha256').update(LETTER.repeat(1500 * 40)).digest('hex'));
  // The control: the search does find a readable one.
  writeFileSync(join(p.out, 'control'), LETTER);
  assert.equal(readable(p.base).length, 1);
  // The advice comes once, and never with the key.
  assert.equal(p.said.filter((s) => /Without the key nobody can open one/.test(s)).length, 1);
  await p.next();
  assert.equal(p.said.length, 1);
  assert.ok(!p.said.join().includes(readKey(p.keyFile).toString('hex').slice(0, 8)));
});

test('changed, cut, swapped or missing files are noticed', async (t) => {
  const p = place(t);
  const path = await p.next();
  const other = await p.next();
  const spoil = async (work) => {
    const copy = join(p.base, 'spoiled');
    cpSync(path, copy, { recursive: true });
    try { work(copy); return await checkBackup(copy).catch((e) => [e.message]); } finally { rmSync(copy, { recursive: true }); }
  };
  assert.deepEqual(await spoil(() => undefined), []);
  const flip = (file, at) => (copy) => { const f = join(copy, file); const d = readFileSync(f); d[at < 0 ? d.length + at : at] ^= 1; writeFileSync(f, d); };
  for (const [what, work] of Object.entries({
    'a byte of the data': flip('data.enc', SEGMENT + 100), 'a byte of the manifest': flip('manifest.enc', -20),
    'cut data': (c) => truncateSync(join(c, 'data.enc'), SEGMENT), 'cut manifest': (c) => truncateSync(join(c, 'manifest.enc'), 50),
    'longer data': (c) => appendFileSync(join(c, 'data.enc'), 'x'),
    'data of another backup': (c) => copyFileSync(join(other, 'data.enc'), join(c, 'data.enc')),
    'manifest of another backup': (c) => copyFileSync(join(other, 'manifest.enc'), join(c, 'manifest.enc')),
    'about of another backup': (c) => copyFileSync(join(other, 'about.json'), join(c, 'about.json')),
    'files exchanged': (c) => { renameSync(join(c, 'data.enc'), join(c, 'x')); renameSync(join(c, 'manifest.enc'), join(c, 'data.enc')); renameSync(join(c, 'x'), join(c, 'manifest.enc')); },
    'another date': (c) => writeFileSync(join(c, 'about.json'), readFileSync(join(c, 'about.json'), 'utf8').replace(/"made_at":"2/, '"made_at":"3')),
  })) assert.match((await spoil(work)).join(), damaged, what);
  assert.match((await spoil((c) => rmSync(join(c, 'data.enc')))).join(), /ENOENT/);
});

test('the wrong key, a missing key and a key that was not copied exactly', async (t) => {
  const p = place(t);
  const path = await p.next();
  const key = readKey(p.keyFile);
  const kept = join(p.base, 'kept.txt');
  writeFileSync(kept, `Dear me,\r\n${keyText(key).toUpperCase().replaceAll('-', ' ')}\r\nbe careful`);
  assert.ok(parseKey(readFileSync(kept, 'utf8')).equals(key), 'capitals, spaces and text around it do not matter');
  const wrong = join(p.base, 'wrong.txt');
  writeFileSync(wrong, keyText(newKey()));
  await assert.rejects(checkBackup(path, null, wrong), /wrong key/);
  await assert.rejects(checkBackup(path, null, newKey()), /wrong key/);
  const text = keyText(key);
  assert.throws(() => parseKey(text.slice(0, -1) + (text.endsWith('0') ? '1' : '0')), /not copied exactly/);
  assert.throws(() => parseKey(text.slice(0, -3)), /not copied exactly/);

  // Gone: the backups that need it stay, no new key covers it up, and the copy brings everything back.
  rmSync(p.keyFile);
  await assert.rejects(checkBackup(path), /not on this computer/);
  assert.deepEqual(await checkBackup(path, null, kept), []);
  const before = p.list();
  await assert.rejects(p.next({ days: 7 }), /key for the backups is gone/);
  assert.ok(!existsSync(p.keyFile));
  assert.deepEqual(p.list(), before);
  assert.match(backupNotice({ container: CONTAINER, running: false }).join(), /key for the backups is gone/);
  writeKey(p.home, readKey(kept));
  assert.deepEqual(await checkBackup(path), []);
  assert.ok(writeKey(p.home, newKey()).equals(key), 'a key is never written over');
  await p.next();
});

test('interrupted: nothing readable, nothing that looks like a backup, the old ones stay', async (t) => {
  const p = place(t);
  const good = await p.next();
  for (const broken of [0, 1, 39]) await assert.rejects(p.next({ days: 7, make: maker({ broken }) }), /docker exec failed/);
  assert.deepEqual(p.list(), [basename(good)]);
  // Killed: a program of its own that ends in the middle of the writing, after a megabyte is on the disk; and before each later step.
  for (const step of ['data', 'before the manifest', 'before the name']) {
    const code = `import { backup, writeBackup } from ${JSON.stringify(new URL('../../scripts/backup.mjs', import.meta.url).href)};
      const stop = () => process.kill(process.pid, 'SIGKILL'); const step = ${JSON.stringify(step)};
      const manifest = { made_at: new Date().toISOString(), key_id: 'ours', tables: {} };
      if (step === 'before the manifest') manifest.toJSON = stop;
      await backup({ container: ${JSON.stringify(CONTAINER)}, out: ${JSON.stringify(p.out)}, make: async (_, path, key) => {
        await writeBackup(path, key, manifest, async (to) => {
          for (let i = 0; i < 60; i += 1) { if (!to.write(Buffer.from(${JSON.stringify(LETTER)}.repeat(1500)))) await new Promise((d) => to.once('drain', d)); }
          if (step === 'data') { await new Promise((d) => setTimeout(d, 300)); stop(); }
          to.end();
        });
        if (step === 'before the name') stop();
        return manifest; } });`;
    const { status, signal } = spawnSync(process.execPath, ['--input-type=module', '-e', code], { env: process.env });
    assert.ok(status !== 0 || signal, `${step}: it was ended`);
    const half = p.list().filter((n) => n.startsWith('partial-'));
    assert.equal(half.length, 1, step);
    assert.ok(statSync(join(p.out, half[0], 'data.enc')).size >= SEGMENT, step);
    assert.equal(existsSync(join(p.out, half[0], 'manifest.enc')), step === 'before the name', step);
    assert.deepEqual(readable(p.base), [], step);
    // Still perhaps in the making; a day later it goes.
    await p.next({ days: 7 });
    assert.ok(p.list().includes(half[0]));
    renameSync(join(p.out, half[0]), join(p.out, `partial-${nameAt(Date.now() - 2 * DAY)}`));
    await p.next({ days: 7 });
    assert.ok(!p.list().some((n) => n.startsWith('partial-')), step);
  }
  assert.deepEqual(await checkBackup(good), []);
});

test('a folder that cannot be written to, and a full disk', async (t) => {
  const p = place(t);
  const file = join(p.base, 'a file');
  writeFileSync(file, '');
  await assert.rejects(p.next({ out: join(file, 'backups') }));
  assert.match(load(CONTAINER, 'record').failure.reason, /\((ENOENT|ENOTDIR|EEXIST)\)$/);
  assert.ok(!load(CONTAINER, 'record').failure.reason.includes(p.base), 'the reason names no path');

  const good = await p.next();
  if (process.platform === 'win32') {
    const who = `${process.env.USERDOMAIN}\\${process.env.USERNAME}`;
    assert.equal(spawnSync('icacls', [p.out, '/deny', `${who}:(AD,WD)`]).status, 0);
    try { await assert.rejects(p.next({ days: 1 }), { code: 'EPERM' }); } finally { spawnSync('icacls', [p.out, '/remove:d', who]); }
  } else if (process.getuid() !== 0) {
    chmodSync(p.out, 0o500);
    try { await assert.rejects(p.next({ days: 1 }), { code: 'EACCES' }); } finally { chmodSync(p.out, 0o700); }
  }
  assert.deepEqual(p.list(), [basename(good)]);

  // Only where a small disk is at hand (see docs/RECOVERY.md, The exercise).
  if (process.env.SMALL_DISK) {
    const out = join(process.env.SMALL_DISK, 'backups');
    await assert.rejects(p.next({ out }), { code: 'ENOSPC' });
    assert.deepEqual(p.list(out), []);
    assert.match(load(CONTAINER, 'record').failure.reason, /the disk is full/);
    save(CONTAINER, 'settings', { offsite: process.env.SMALL_DISK });
    const made = await p.next();
    assert.deepEqual(await checkBackup(made), []);
    assert.match(p.said.at(-1), /not copied to the other place: the disk is full/);
    assert.deepEqual(p.list(join(process.env.SMALL_DISK, 'trial')), []);
  }
});

test('encrypted ones go by age, never the newest, whatever key they had; those of another server stay', async (t) => {
  const p = place(t);
  mkdirSync(p.out);
  const put = async (days, server) => {
    const at = Date.now() - days * DAY;
    await maker({ at, server, parts: 1 })(null, join(p.out, nameAt(at)), newKey());
    return nameAt(at);
  };
  writeKey(p.home, newKey());
  const [, other, young] = [await put(9), await put(8, 'theirs'), await put(6)];
  const made = await p.next({ days: 7 });
  assert.deepEqual(p.list(), [other, young, basename(made)].sort());
  // The owner's shorter setting counts, a longer one does not.
  save(CONTAINER, 'settings', { days: 30 });
  await p.next({ days: 7 });
  assert.ok(p.list().includes(young));
  save(CONTAINER, 'settings', { days: 5 });
  await assert.rejects(p.next({ days: 7, make: maker({ broken: 0 }) }));
  assert.ok(p.list().includes(young), 'a failed one removes nothing');
  await p.next({ days: 7 });
  assert.ok(!p.list().includes(young));
});

test('older plain backups: named, still good, encrypted or removed only when asked', async (t) => {
  const p = place(t);
  mkdirSync(p.out);
  const plain = (days) => {
    const at = Date.now() - days * DAY;
    const path = join(p.out, nameAt(at));
    mkdirSync(path);
    writeFileSync(join(path, 'data.dump'), LETTER);
    writeFileSync(join(path, 'manifest.json'), JSON.stringify({ made_at: new Date(at).toISOString(), key_id: 'ours', bytes: LETTER.length,
      sha256: createHash('sha256').update(LETTER).digest('hex'), users: [], tables: { 'private.settings': { rows: 1 } } }));
    return nameAt(at);
  };
  const [one, two] = [plain(3), plain(2)];
  await assert.rejects(encryptOld({ ...p.options, remove: true }), /no good encrypted backup/);
  assert.deepEqual(p.list(), [one, two]);
  await p.next({ days: 7 });
  assert.ok(p.said.some((s) => /^2 older backup\(s\) are not encrypted/.test(s)));
  assert.equal(readable(p.out).length, 2, 'never silently');
  assert.equal((await readManifest(join(p.out, one))).key_id, 'ours');

  writeFileSync(join(p.out, two, 'data.dump'), `${LETTER}!`);
  assert.deepEqual(await encryptOld(p.options), [one]);
  assert.match(p.said.at(-1), /is damaged and stays/);
  assert.equal(readable(p.out).length, 1);
  const sealed = p.list().find((n) => n.slice(0, 19) === one.slice(0, 19));
  assert.deepEqual(await checkBackup(join(p.out, sealed)), []);
  assert.equal((await readManifest(join(p.out, sealed))).made_at.replace(/[:.]/g, '-'), one, 'it keeps its age');
  assert.deepEqual(await encryptOld({ ...p.options, remove: true }), [two]);
  assert.deepEqual(readable(p.out), []);
});

test('copies: only encrypted files, compared, with the same end; a missing disk costs nothing', async (t) => {
  const p = place(t);
  save(CONTAINER, 'settings', { offsite: p.away });
  const target = join(p.away, 'trial');
  const first = basename(await p.next({ days: 7 }));
  assert.deepEqual(p.list(target), [first]);
  assert.deepEqual(readdirSync(join(target, first)).sort(), ['about.json', 'data.enc', 'manifest.enc']);
  assert.deepEqual(readable(p.away), []);
  assert.deepEqual(await checkBackup(join(target, first)), []);

  // Away for a while: said, noted, and made up for later.
  renameSync(p.away, `${p.away} away`);
  const second = basename(await p.next({ days: 7 }));
  assert.match(p.said.at(-1), /is made, but not copied[^]*is not there/);
  assert.ok(!existsSync(p.away), 'the folder is not made up');
  assert.match(backupNotice({ container: CONTAINER, running: true }).join('\n'), /copy of the backups in the other place is not up to date/);
  renameSync(`${p.away} away`, p.away);
  // A disk that writes something else: that copy does not stay, and the older ones do.
  const old = nameAt(Date.now() - 9 * DAY);
  await maker({ at: Date.now() - 9 * DAY, parts: 1 })(null, join(target, old), newKey());
  await p.next({ days: 7, copy: async (from, to) => { const d = readFileSync(from); d[d.length >> 1] ^= 1; writeFileSync(to, d); } });
  assert.match(p.said.at(-1), /was not the same as the original/);
  assert.deepEqual(p.list(target), [first], 'the last good copy stays, one past its end does not');
  const last = basename(await p.next({ days: 7 }));
  assert.deepEqual(p.list(target), p.list(), 'all that were missing, without the old one');
  assert.ok(p.list(target).includes(second) && p.list(target).includes(last));
  assert.deepEqual(backupNotice({ container: CONTAINER, running: true }).filter((l) => /copy of the backups/.test(l)), []);
});

test('copies and key never come together', async (t) => {
  const p = place(t);
  await p.next();
  const where = { container: CONTAINER, out: p.out };
  for (const bad of [p.base, process.env.PILOT_SECRETS, p.home]) assert.throws(() => refusePlace(bad, where), /the key is in this folder/, bad);
  for (const bad of [p.out, join(p.out, 'x')]) assert.throws(() => refusePlace(bad, where), /already there/, bad);
  refusePlace(p.away, where);
  save(CONTAINER, 'settings', { offsite: p.away });
  for (const bad of [p.away, join(p.away, 'trial'), p.out]) assert.throws(() => refuseKeyPlace(join(bad, 'key.txt'), where), /backups are in this folder/, bad);
  assert.throws(() => refuseKeyPlace(join(p.home, 'key.txt'), where), /already is/);
  const stick = join(p.base, 'stick');
  mkdirSync(stick);
  refuseKeyPlace(join(stick, 'key.txt'), where);
  // Put there by hand later on: nothing more is copied.
  for (const spot of [join(p.away, 'my key.txt'), join(p.away, 'trial', 'key')]) {
    await p.next();
    const copies = p.list(join(p.away, 'trial')).length;
    writeFileSync(spot, `x\n${keyText(readKey(p.keyFile))}`);
    await p.next();
    assert.match(p.said.at(-1), /not copied[^]*the key is in this folder, in the file/);
    rmSync(spot);
    assert.equal(p.list(join(p.away, 'trial')).length, copies);
  }
  const cloud = process.env.OneDrive;
  process.env.OneDrive = p.base;
  try { assert.throws(() => refusePlace(p.away, where), /OneDrive copies this project too/); } finally { if (cloud === undefined) delete process.env.OneDrive; else process.env.OneDrive = cloud; }
});

test('the owner is told of a failure and of an old backup, without anything private', async (t) => {
  const p = place(t);
  const notice = (running, now) => backupNotice({ container: CONTAINER, running, now }).filter((l) => l.startsWith('ATTENTION')).join('\n');
  assert.match(notice(true), /there is no good backup yet/);
  await p.next();
  assert.equal(notice(true), '');
  assert.equal(notice(true, Date.now() + (OLD_DAYS - 0.1) * DAY), '');
  assert.match(notice(true, Date.now() + (OLD_DAYS + 0.1) * DAY), /more than 2 days although the server runs\. The last good one is from/);
  assert.equal(notice(false, Date.now() + 30 * DAY), '', 'a stopped one has not changed');
  await assert.rejects(p.next({ make: maker({ broken: 1 }) }));
  assert.match(notice(false), /failed: docker exec failed\nThe last good one is from/);
  await p.next();
  assert.equal(notice(true), '');
  // Until the key is somewhere else, every notice says so.
  assert.match(backupNotice({ container: CONTAINER, running: true }).join(), /Without the key nobody/);
  record(CONTAINER, { key_saved: { at: new Date().toISOString() } });
  assert.deepEqual(backupNotice({ container: CONTAINER, running: true }), []);
  // A damaged record is no silence.
  writeFileSync(join(p.home, 'backup-status.json'), '{');
  assert.match(notice(true), /there is no good backup yet/);
  await p.next();
  assert.equal(notice(true), '');

  let parse; try { JSON.parse(`{"body": ${LETTER}`); } catch (e) { parse = e; }
  assert.match(parse.message, /Walk/, 'the control: it does quote');
  for (const e of [parse, Object.assign(new Error(`invalid input: "${LETTER}"`), { code: '22P02' })]) assert.doesNotMatch(reason(e), /Walk|lake/);
});

test('the daily run: one a day, again after a failure, nothing while the pilot is stopped', async (t) => {
  const p = place(t);
  const daily = (state, more) => run({ ...p.options, running: async () => state, make: maker({ parts: 1 }), ...more });
  for (const state of [null, false]) assert.match(await daily(state), /stopped, so nothing has changed/);
  assert.ok(!existsSync(p.out));
  assert.match(await daily(true), /made and checked/);
  assert.match(await daily(true), /today already/);
  assert.equal(p.list().length, 1);
  assert.match(await daily(true, { now: true }), /made and checked/);
  await assert.rejects(daily(true, { now: true, make: maker({ broken: 0 }) }), /docker exec failed/);
  assert.match(await daily(true), /made and checked/, 'the next look tries again');
  record(CONTAINER, { success: { at: new Date(Date.now() - 21 * 3_600_000).toISOString() } });
  assert.match(await daily(true), /made and checked/, 'the next day');
  await assert.rejects(run({ ...p.options, running: async () => { throw new Error('Docker is not installed on this computer'); } }));
  assert.match(load(CONTAINER, 'record').failure.reason, /Docker is not installed/);
});

test('the commands for the key: saved, never into a log, put back on a new computer', async (t) => {
  const p = place(t);
  const path = await p.next();
  const auto = (...args) => { const r = spawnSync(process.execPath, [join(scripts, 'auto-backup.mjs'), ...args, '--pilot', 'trial', '--out', p.out], { encoding: 'utf8' }); return `${r.status} ${r.stdout}${r.stderr}`; };
  const secret = keyText(readKey(p.keyFile)).split(' ')[2];
  const file = join(p.base, 'stick.txt');
  assert.match(auto('key', 'show'), /^1 Failed: Only shown in a window/);
  assert.match(auto('key', 'save', file), /^0 Saved and read again/);
  assert.match(auto('key', 'save', file), /^1 .*EEXIST/, 'never over a file');
  assert.match(auto('key', 'new'), /^1 .*a key already/);
  assert.match(auto('days', '8'), /^1 .*PRIVACY/);
  assert.match(auto('days', '3'), /^0 /);
  assert.equal(load(CONTAINER, 'settings').days, 3);
  assert.match(auto('offsite', p.base), /^1 .*key is in this folder/);
  assert.match(auto('offsite', join(p.base, 'nowhere')), /^1 .*no such folder/);
  assert.match(auto('offsite', p.away), /^0 .*encrypted copies go to/);

  rmSync(process.env.PILOT_SECRETS, { recursive: true }); // the computer is lost
  const check = (...args) => { const r = spawnSync(process.execPath, [join(scripts, 'backup.mjs'), 'check', path, ...args], { encoding: 'utf8', env: { ...process.env, DOCKER_HOST: 'tcp://127.0.0.1:1' } }); return `${r.status} ${r.stdout}${r.stderr}`; };
  assert.match(check(), /^1 .*key for this backup is not on this computer/);
  assert.match(check('--key', file), /^0 Complete and undamaged/, 'without any server');
  assert.match(auto('key', 'restore', path), /^1 /);
  assert.match(auto('key', 'restore', file), /^0 The key is back/);
  assert.match(check(), /^0 Complete/);
  for (const out of [auto('key', 'restore', file), auto('key', 'show')]) assert.ok(!out.includes(secret.slice(0, 8)));
});

test('who left and who moved since the backup, from an id list or a later backup', () => {
  const [a, b, c, d] = ['a', 'b', 'c', 'd'].map((x) => `${x.repeat(8)}-0000-4000-8000-000000000000`);
  const manifest = { key_id: 'k', made_at: '2026-01-01T00:00:00.000Z', users: [a, b, c, d], moved: [{ id: c, at: '1' }, { id: d, at: '1' }] };
  const ids = { key_id: 'k', made_at: '2026-01-02T00:00:00.000Z', users: [b, c, d], deleted: [a], moved: [{ id: a, at: '1' }, { id: b, at: '1' }, { id: c, at: '1' }, { id: d, at: '2' }] };
  const { left, moved } = leftSince(manifest, ids);
  assert.deepEqual([left, moved], [[a], [b, d]]);
  assert.deepEqual(leftSince({ ...manifest, moved: undefined }, { ...ids, moved: undefined }).moved, []);
  const sql = afterRestoreSql(manifest, { left, moved });
  assert.match(sql, new RegExp(`delete_account\\('${a}'\\)`));
  assert.equal(sql.match(/update auth\.users set email/g).length, 2);
  assert.throws(() => afterRestoreSql(manifest, { moved: [`'; drop table x`] }), /Not an account id/);
});

test('a clock that ran ahead: the next day has its backup, and the wrongly dated one goes too', async (t) => {
  const p = place(t);
  save(CONTAINER, 'settings', { offsite: p.away });
  const target = join(p.away, 'trial');
  const daily = () => run({ ...p.options, running: async () => true, make: maker({ parts: 1 }) });
  const travel = async (days, work) => { t.mock.timers.enable({ apis: ['Date'], now: Date.now() + days * DAY }); try { return await work(); } finally { t.mock.timers.reset(); } };
  const notice = () => backupNotice({ container: CONTAINER, running: true }).join('\n');

  const ahead = await travel(400, async () => { await daily(); await assert.rejects(p.next({ make: maker({ broken: 0 }) })); return p.list()[0]; });
  record(CONTAINER, { failure: undefined });
  assert.match(notice(), /dated in the future/);
  assert.match(await daily(), /made and checked/);
  assert.equal(notice().match(/ATTENTION/), null);
  assert.match(await daily(), /today already/);
  // Its true age is not known, so its 7 days begin when it is noticed.
  assert.equal(p.list().length, 2);
  assert.ok(p.said.some((s) => /date in the future/.test(s)));
  await travel(6, () => p.next({ days: 7 }));
  assert.ok(p.list().includes(ahead) && p.list(target).includes(ahead));
  await travel(8, () => p.next({ days: 7 }));
  assert.ok(!p.list().includes(ahead) && !p.list(target).includes(ahead));
  // A failure noted by the wrong clock does not outlive the next success.
  await travel(400, () => assert.rejects(p.next({ make: maker({ broken: 0 }) })));
  await p.next();
  assert.equal(notice().match(/failed/), null);
});

test('a clock that is behind takes no good backups away, and half-made ones of the future go', async (t) => {
  const p = place(t);
  const [one, two] = [basename(await p.next()), basename(await p.next())];
  const half = `partial-${nameAt(Date.now() + 400 * DAY)}`;
  mkdirSync(join(p.out, half));
  writeFileSync(join(p.out, half, 'data.enc'), 'x');
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() - 900 * DAY });
  await p.next({ days: 7 });
  t.mock.timers.reset();
  assert.ok(p.list().includes(one) && p.list().includes(two) && p.list().includes(half));
  await p.next({ days: 7 });
  assert.ok(p.list().includes(one) && p.list().includes(two));
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() + 2 * DAY });
  await p.next({ days: 7 });
  t.mock.timers.reset();
  assert.ok(!p.list().includes(half));
});

test('a damaged backup here, or a full second disk, does not keep old copies alive', async (t) => {
  const p = place(t);
  save(CONTAINER, 'settings', { offsite: p.away });
  const target = join(p.away, 'trial');
  await p.next({ days: 7 });
  const old = nameAt(Date.now() - 9 * DAY);
  const putOld = () => maker({ at: Date.now() - 9 * DAY, parts: 1 })(null, join(target, old), newKey());
  const bad = nameAt(Date.now() - DAY);
  await maker({ at: Date.now() - DAY, parts: 1 })(null, join(p.out, bad), readKey(p.keyFile));
  rmSync(join(p.out, bad, 'data.enc'));
  await putOld();
  const made = basename(await p.next({ days: 7 }));
  assert.ok(p.list(target).includes(made));
  assert.ok(!p.list(target).includes(old) && !p.list(target).some((n) => n.endsWith(bad)));
  assert.match(p.said.join('\n'), new RegExp(`${bad}.*damaged`));
  assert.match(backupNotice({ container: CONTAINER, running: true }).join('\n'), new RegExp(`${bad}.*damaged`));
  rmSync(join(p.out, bad), { recursive: true });
  await p.next({ days: 7 });
  assert.doesNotMatch(backupNotice({ container: CONTAINER, running: true }).join('\n'), /damaged/);

  await putOld();
  await p.next({ days: 7, copy: full });
  assert.ok(!p.list(target).includes(old) && p.list(target).includes(made));
  // The only copy there stays, however old.
  rmSync(target, { recursive: true });
  mkdirSync(target);
  await putOld();
  await p.next({ days: 7, copy: full });
  assert.deepEqual(p.list(target), [old]);
});

test('the daily task before its first run', () => {
  // What Windows PowerShell writes for a time that is not there yet.
  const text = taskText({ state: 'Ready', arguments: 'x', last: {}, next: '2026-12-23T19:12:39' }, 'x');
  assert.match(text, /Last look: none yet\. Next: 23 Dec 2026/);
  assert.match(taskText({ state: 'Ready', arguments: 'x', last: '2026-12-23T18:12:39', next: {} }, 'x'), /Last look: 23 Dec 2026, 18:12\. Next: within the hour/);
});

const goodOnes = async (at, key) => {
  const found = [];
  for (const name of existsSync(at) ? readdirSync(at).filter((n) => /^\d{4}-/.test(n)) : []) {
    if ((await checkBackup(join(at, name), null, key).catch(() => ['no'])).length === 0) found.push(name);
  }
  return found;
};
const full = async () => { throw Object.assign(new Error('full'), { code: 'ENOSPC', syscall: 'write' }); };

test('a damaged newer copy never costs the last good one', async (t) => {
  const p = place(t);
  save(CONTAINER, 'settings', { offsite: p.away });
  const target = join(p.away, 'trial');
  const key = writeKey(p.home, newKey());
  mkdirSync(target);
  const put = async (days) => { const at = Date.now() - days * DAY; await maker({ at, parts: 1 })(null, join(target, nameAt(at)), key); return nameAt(at); };
  const [older, good, bad] = [await put(10), await put(9), await put(4)];
  truncateSync(join(target, bad, 'data.enc'), 60);
  await p.next({ days: 7, copy: full });
  assert.deepEqual(p.list(target), [good, bad], 'what is older than the good one still goes');
  assert.match(p.said.join('\n'), new RegExp(`${bad}.*cannot be opened`));
  // None that can be opened: everything stays, and that is said.
  truncateSync(join(target, good, 'data.enc'), 60);
  await p.next({ days: 7, copy: full });
  assert.deepEqual(p.list(target), [good, bad]);
  assert.match(backupNotice({ container: CONTAINER, running: true }).join('\n'), /No copy there can be opened[^]*nothing was removed/);
  assert.ok(!p.list(target).includes(older));
  const made = basename(await p.next({ days: 7 }));
  assert.ok(p.list(target).includes(made) && !p.list(target).includes(good));
});

test('300 random steps: a place that had a good backup is never left without one', async (t) => {
  const p = place(t);
  save(CONTAINER, 'settings', { offsite: p.away });
  const target = join(p.away, 'trial');
  const key = writeKey(p.home, newKey());
  let seed = Number(process.env.SEED ?? 20261223);
  const dice = (n) => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return Math.floor((seed / 2 ** 32) * n); };
  const pick = (list) => list[dice(list.length)];
  let truth = Date.now();
  const seen = { removed: 0, lastSaved: 0 };
  for (let step = 0; step < 300; step += 1) {
    truth += dice(3 * DAY) + 1;
    const wrong = pick([0, 0, 0, 0, 0, 0, 400 * DAY, 20 * DAY, -20 * DAY, -900 * DAY]);
    t.mock.timers.enable({ apis: ['Date'], now: truth + wrong });
    for (const at of [p.out, target]) {
      const names = existsSync(at) ? p.list(at).filter((n) => /^\d/.test(n)) : [];
      if (!names.length || dice(3)) continue;
      const file = join(at, dice(2) ? names.at(-1) : pick(names), pick(['about.json', 'data.enc', 'manifest.enc']));
      if (existsSync(file)) pick([() => rmSync(file), () => truncateSync(file, statSync(file).size >> 1), () => { const d = readFileSync(file); d[d.length >> 1] ^= 1; writeFileSync(file, d); }])();
    }
    const before = [await goodOnes(p.out, key), await goodOnes(target, key)];
    const how = pick(['well', 'well', 'broken', 'full', 'full', 'spoiled', 'unplugged']);
    if (how === 'unplugged') renameSync(p.away, `${p.away} away`);
    await p.next({ days: 7, make: maker({ parts: 1, ...(how === 'broken' && { broken: 0 }) }), ...(how === 'full' && { copy: full }),
      ...(how === 'spoiled' && { copy: async (from, to) => { const d = readFileSync(from); d[d.length >> 1] ^= 1; writeFileSync(to, d); } }) }).catch((e) => { if (how !== 'broken') throw e; });
    if (how === 'unplugged') renameSync(`${p.away} away`, p.away);
    const after = [await goodOnes(p.out, key), await goodOnes(target, key)];
    for (const i of [0, 1]) {
      assert.ok(!before[i].length || after[i].length, `step ${step}, ${how}, clock ${wrong / DAY} days: the last good backup in place ${i} is gone`);
      seen.removed += before[i].filter((n) => !after[i].includes(n)).length;
    }
    if (how === 'full' && before[1].length === 1) seen.lastSaved += 1;
    t.mock.timers.reset();
  }
  assert.ok(seen.removed > 50 && seen.lastSaved > 5, `the steps reach what they are for: ${JSON.stringify(seen)}`);
});
