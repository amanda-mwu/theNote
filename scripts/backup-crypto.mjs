// How a backup is encrypted, and its key. Used by backup.mjs; guide: docs/RECOVERY.md.
// AES-256-GCM in segments of 1 MB, laid out like the streaming format of Google's Tink library (AES256_GCM_HKDF_1MB, the STREAM construction):
//   length of the head (1 byte) | salt (32) | nonce prefix (7) | segments, each with its tag (16)
// Every file has a key of its own: HKDF-SHA256 of the backup key, the random salt and `about`, a text that says what the file is. A
// segment's nonce is the prefix, its number and whether it is the last. So a changed byte, a cut end, segments in another order and a file
// that belongs elsewhere are all refused.
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'node:crypto';
import { linkSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { Transform } from 'node:stream';

/** The files of an encrypted backup. */
export const SEALED = ['about.json', 'data.enc', 'manifest.enc'];
export const SEGMENT = 1 << 20;
const [SALT, PREFIX, TAG] = [32, 7, 16];
const HEAD = 1 + SALT + PREFIX;

export class Damaged extends Error {
  constructor() { super('This backup is damaged: a file was changed, cut off, or belongs to another backup.'); }
}

const fileKey = (key, salt, about) => Buffer.from(hkdfSync('sha256', key, salt, Buffer.from(about), 32));
function nonce(prefix, number, last) {
  const n = Buffer.alloc(12);
  prefix.copy(n);
  n.writeUInt32BE(number, PREFIX); // throws before a number could come twice
  n[11] = last ? 1 : 0;
  return n;
}

/**
 * Cuts a stream into segments of `size` and passes on what `work(segment, number, last)` makes of each; the first is shorter, by the head.
 * `start` gets the first `skip` bytes and may return something to put in front.
 */
function segments({ size, skip = 0, start, work }) {
  let parts = []; let have = 0; let number = 0; let begun = false;
  const take = (n) => {
    const all = Buffer.concat(parts, have);
    parts = [all.subarray(n)];
    have -= n;
    return all.subarray(0, n);
  };
  const begin = (stream) => {
    if (begun) return true;
    if (have < skip) return false;
    begun = true;
    const head = start(take(skip));
    if (head) stream.push(head);
    return true;
  };
  const attempt = (done, job) => { try { job(); } catch (e) { done(e); return; } done(); };
  return new Transform({
    transform(chunk, _, done) {
      attempt(done, () => {
        parts.push(chunk);
        have += chunk.length;
        if (!begin(this)) return;
        // One byte more has to be there: only the end of the stream says which segment is the last.
        for (let room = size - (number ? 0 : HEAD); have > room; room = size) { this.push(work(take(room), number, false)); number += 1; }
      });
    },
    flush(done) {
      attempt(done, () => {
        if (!begin(this)) throw new Damaged();
        this.push(work(take(have), number, true));
      });
    },
  });
}

export function encrypt(key, about) {
  const [salt, prefix] = [randomBytes(SALT), randomBytes(PREFIX)];
  const own = fileKey(key, salt, about);
  return segments({
    size: SEGMENT - TAG,
    start: () => Buffer.concat([Buffer.of(HEAD), salt, prefix]),
    work: (plain, number, last) => {
      const c = createCipheriv('aes-256-gcm', own, nonce(prefix, number, last));
      return Buffer.concat([c.update(plain), c.final(), c.getAuthTag()]);
    },
  });
}

/** Passes on only what is proved, segment by segment. That nothing is missing is known at the end: until then, change nothing for good. */
export function decrypt(key, about) {
  let own; let prefix;
  return segments({
    size: SEGMENT,
    skip: HEAD,
    start: (head) => {
      if (head[0] !== HEAD) throw new Damaged();
      own = fileKey(key, head.subarray(1, 1 + SALT), about);
      prefix = Buffer.from(head.subarray(1 + SALT));
    },
    work: (sealed, number, last) => {
      if (sealed.length < TAG) throw new Damaged();
      const d = createDecipheriv('aes-256-gcm', own, nonce(prefix, number, last), { authTagLength: TAG });
      d.setAuthTag(sealed.subarray(sealed.length - TAG));
      const plain = d.update(sealed.subarray(0, sealed.length - TAG));
      try { d.final(); } catch { throw new Damaged(); }
      return plain;
    },
  });
}

// The key --------------------------------------------------------------------------------------

/** Where the secrets of the servers on this computer are; Git ignores it. Only tests use another place. */
export const secrets = () => resolve(process.env.PILOT_SECRETS ?? join(import.meta.dirname, '../.pilot'));
export const KEY_FILE = 'backup.key';
/** The folder there that belongs to a database container: the pilot's own, without what Docker adds to the name. */
export const homeOf = (container) => join(secrets(), container.replace(/-db-\d+$/, ''));

export const newKey = () => randomBytes(32);
/** Tells keys apart without giving them away. */
export const keyName = (key) => Buffer.from(hkdfSync('sha256', key, '', 'the-note backup key name', 8)).toString('hex');
const WORD = 'the-note-backup-key';
export const keyText = (key) => `${WORD} ${keyName(key)} ${key.toString('hex').match(/.{8}/g).join('-')}`;

/** Finds the key in a text. Null when there is none; an error when it was not copied exactly. */
export function parseKey(text) {
  const found = text.match(new RegExp(`${WORD.replaceAll('-', '[\\s-]')}\\s+([0-9a-f]+)\\s+([0-9a-f\\s-]+)`, 'i'));
  if (!found) return null;
  const key = Buffer.from(found[2].replace(/[^0-9a-f]/gi, '').slice(0, 64), 'hex');
  if (key.length !== 32 || keyName(key) !== found[1].toLowerCase()) throw new Error('This key was not copied exactly. Compare it with the original.');
  return key;
}

/** Null when there is no such file. */
export function readKey(file) {
  let text;
  try { text = readFileSync(file, 'utf8'); } catch (e) {
    if (e.code === 'ENOENT') return null;
    throw e;
  }
  const key = parseKey(text);
  if (!key) throw new Error('The file for the backup key holds no key.');
  return key;
}

/** Puts a key in its place, whole or not at all, and never over another one. Returns the key that is there now. */
export function writeKey(home, key) {
  mkdirSync(home, { recursive: true });
  const [file, draft] = [join(home, KEY_FILE), join(home, `${KEY_FILE}.${process.pid}.tmp`)];
  try {
    writeFileSync(draft, `${keyText(key)}\n`, { mode: 0o600, flush: true });
    try { linkSync(draft, file); } catch (e) { if (e.code !== 'EEXIST') throw e; }
  } finally { rmSync(draft, { force: true }); }
  const kept = readKey(file);
  if (!kept) throw new Error('The backup key could not be stored.');
  return kept;
}

/** The key a backup was made with: from the file that was named, or from any server on this computer. */
export function findKey(name, file) {
  if (file) {
    const key = readKey(resolve(file));
    if (!key) throw new Error('There is no such key file.');
    if (keyName(key) !== name) throw new Error('This is the wrong key: the backup was made with another one.');
    return key;
  }
  let homes = [];
  try { homes = readdirSync(secrets(), { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name); } catch { /* none yet */ }
  for (const home of homes) {
    let key = null;
    try { key = readKey(join(secrets(), home, KEY_FILE)); } catch { /* another server's trouble */ }
    if (key && keyName(key) === name) return key;
  }
  throw new Error(`The key for this backup is not on this computer. Take the copy you kept: add --key <file>, or put it back with
  node scripts/auto-backup.mjs key restore <file>`);
}
