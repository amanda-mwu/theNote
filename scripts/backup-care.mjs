// What belongs to the backups of one server besides the files: the owner's settings, a record of the last success and failure, the copy on
// another disk, and the warnings for people. All of it is in .pilot/<name>/. Used by backup.mjs, auto-backup.mjs and pilot.mjs.
import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream, existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { mkdir, rename, rm } from 'node:fs/promises';
import { basename, isAbsolute, join, parse, relative, resolve } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { SEALED, homeOf, parseKey, secrets } from './backup-crypto.mjs';

const DAY = 86_400_000;
export const OLD_DAYS = 2;
export const KEY_ADVICE = `Backups are encrypted. Without the key nobody can open one after this computer is lost, so keep a copy of the key somewhere else:
  node scripts/auto-backup.mjs key save <file on a USB stick that you keep elsewhere>`;

/** Why something failed, without anything private: errors of the database and of JSON can quote what they stumbled over, others name paths. */
export function reason(e) {
  if (e instanceof SyntaxError) return 'something could not be read: it is damaged';
  if (e.syscall || e.errno !== undefined) {
    const known = { ENOSPC: 'the disk is full', EACCES: 'this folder may not be written to', EPERM: 'this folder may not be written to, or a file in it is open',
      EROFS: 'the disk is read-only', EBUSY: 'a file is open in another program', ENOENT: 'a file or folder is missing', ENOTDIR: 'a folder is missing' };
    return `${known[e.code] ?? 'a file could not be read or written'} (${e.code})`;
  }
  if (/^[0-9A-Z]{5}$/.test(e.code ?? '')) return `the database refused a step (${e.code})`;
  return e.message;
}

// Settings and record --------------------------------------------------------------------------

const files = { settings: 'backup-settings.json', record: 'backup-status.json' };
/** Empty when there is none yet. A damaged one is an error. */
export function load(container, kind) {
  try { return JSON.parse(readFileSync(join(homeOf(container), files[kind]), 'utf8')); } catch (e) {
    if (e.code === 'ENOENT') return {};
    throw e;
  }
}
/** Changes some entries, whole or not at all. */
export function save(container, kind, entries) {
  let now = {};
  try { now = load(container, kind); } catch (e) { if (kind === 'settings') throw e; } // a damaged record starts again
  const home = homeOf(container);
  mkdirSync(home, { recursive: true });
  const draft = join(home, `${files[kind]}.${process.pid}.tmp`);
  try {
    writeFileSync(draft, `${JSON.stringify({ ...now, ...entries }, null, 1)}\n`, { mode: 0o600 });
    renameSync(draft, join(home, files[kind]));
  } finally { rmSync(draft, { force: true }); }
}
/** The record never costs a backup: when it cannot be written, that is said instead. */
export function record(container, entries, warn = console.warn) {
  try { save(container, 'record', entries); } catch (e) { warn(`The record of the backups could not be written: ${reason(e)}.`); }
}

export const when = (at) => new Date(at).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' });
/** More than a corrected clock may be off. A date beyond it came from a clock that ran ahead, and says nothing about the age. */
const inFuture = (at, now) => Date.parse(at) > now + 300_000;
/** Whether the last backup is good and younger than this. A success removes the note of a failure, so the order needs no clock. */
export const isFresh = ({ success, failure }, age, now = Date.now()) => Boolean(success) && !failure && !inFuture(success.at, now) && now - Date.parse(success.at) < age;

/**
 * What the owner has to know, for the next start and status of the pilot. Empty when all is well. `running`: whether the server runs now.
 * A stopped one has not changed since the backup its stop made, so an old backup is only worth a word while it runs.
 */
export function backupNotice({ container, running, now = Date.now() }) {
  let r; let settings; const lines = [];
  try { r = load(container, 'record'); } catch { r = {}; }
  try { settings = load(container, 'settings'); } catch { settings = {}; lines.push('ATTENTION: the settings for the backups are damaged. Name the folder for the copies again: node scripts/auto-backup.mjs offsite <folder>'); }
  const last = r.success ? `The last good one is from ${when(r.success.at)}.` : 'There is no good one yet.';
  if (r.failure) {
    lines.push(`ATTENTION: the backup of ${when(r.failure.at)} failed: ${r.failure.reason.split('\n')[0]}\n${last} Try again: node scripts/auto-backup.mjs run --now`);
  } else if (r.success && inFuture(r.success.at, now)) {
    lines.push(`ATTENTION: the last backup is dated in the future, ${when(r.success.at)}. The clock of this computer was or is wrong. Set it, then: node scripts/auto-backup.mjs run --now`);
  } else if (running && !(now - Date.parse(r.success?.at) <= OLD_DAYS * DAY)) {
    lines.push(`ATTENTION: ${r.success ? `no backup was made for more than ${OLD_DAYS} days although the server runs. ${last}` : 'there is no good backup yet.'}\nMake one: node scripts/auto-backup.mjs run --now   Every day by itself: node scripts/auto-backup.mjs schedule on`);
  }
  if (r.damaged?.length) lines.push(`ATTENTION: ${r.damaged.join(', ')} here is damaged and was not copied to the other place. Newer backups are not affected.`);
  if (settings.offsite && r.copy_problem) {
    lines.push(`The copy of the backups in the other place is not up to date: ${r.copy_problem.reason.split('\n')[0]}\n${r.copy ? `The last copy is from ${when(r.copy.at)}.` : 'There is no copy yet.'} The backups on this computer are not affected.`);
  }
  if (r.success && !r.key_saved) lines.push(KEY_ADVICE);
  return lines;
}

// The copy somewhere else ----------------------------------------------------------------------

const real = (path) => { try { return realpathSync.native(path); } catch { return resolve(path); } };
const within = (child, parent) => { const r = relative(real(parent), real(child)); return r === '' || (!r.startsWith('..') && !isAbsolute(r)); };

/** A folder that must not get the copies: the key is in it or would be, or it is no other place. Throws a sentence for people. */
export function refusePlace(folder, { container, out }) {
  const home = homeOf(container);
  if ([secrets(), home].some((s) => within(s, folder) || within(folder, s))) throw new Error('Refused: the key is in this folder. Copies and key may never be in one place. Choose another folder.');
  if (within(folder, out) || within(out, folder)) throw new Error('Refused: the backups are already there. Choose a folder on another disk, or one that a cloud program copies.');
  for (const cloud of [process.env.OneDrive, process.env.OneDriveConsumer, process.env.OneDriveCommercial].filter(Boolean)) {
    if (within(home, cloud) && within(folder, cloud)) throw new Error('Refused: OneDrive copies this project too, and with it the key. Choose a folder that goes somewhere else.');
  }
  for (const place of [folder, join(folder, basename(home))]) {
    for (const name of existsSync(place) ? readdirSync(place) : []) {
      if (holdsKey(join(place, name))) throw new Error(`Refused: the key is in this folder, in the file ${name}. Move it to another place first.`);
    }
  }
}
function holdsKey(file) {
  try {
    const { size } = statSync(file);
    return size <= 4096 && statSync(file).isFile() && parseKey(readFileSync(file, 'utf8').replaceAll('\0', '')) !== null;
  } catch (e) { return /not copied exactly/.test(e.message); }
}

/** A copy of the key must not lie where the copies of the backups are, nor beside the backups. */
export function refuseKeyPlace(file, { container, out }) {
  const { offsite } = load(container, 'settings');
  const folder = resolve(file, '..');
  if (within(folder, secrets())) throw new Error('Refused: this is where the key already is. Choose a place away from this computer, a USB stick for example.');
  for (const place of [out, offsite].filter(Boolean)) if (within(folder, place)) throw new Error('Refused: the backups are in this folder. Whoever finds both can read the letters.');
  const [disk, project] = [parse(resolve(file)).root.toLowerCase(), parse(import.meta.dirname).root.toLowerCase()];
  if (offsite && disk !== project && disk === parse(resolve(offsite)).root.toLowerCase()) throw new Error('Refused: the copies of the backups are on the same disk. Whoever finds both can read the letters. Take another USB stick, or paper: key show');
}

/** The folder of this server's copies. */
export const placeOf = (container, folder) => join(folder, basename(homeOf(container)));
const copyOne = (from, to) => pipeline(createReadStream(from), createWriteStream(to, { mode: 0o600, flush: true }));
async function hashOf(file) {
  const hash = createHash('sha256');
  await pipeline(createReadStream(file), hash);
  return hash.digest('hex');
}

/**
 * Copies what is missing there of `names`, the newest first. Each is read again and compared before it gets its name. Returns those that
 * cannot be read here and were left out.
 * (`copy` is only for tests: a disk that writes something else.)
 */
export async function copyAway({ container, out, folder, names, copy = copyOne }) {
  if (!existsSync(folder)) throw new Error('the disk or folder for the copies is not there. Connect it; the next backup copies what is missing.');
  refusePlace(folder, { container, out });
  const target = placeOf(container, folder);
  await mkdir(target, { recursive: true });
  const damaged = [];
  for (const name of [...names].sort().reverse()) {
    if (existsSync(join(target, name))) continue;
    let sums;
    try { sums = await Promise.all(SEALED.map((file) => hashOf(join(out, name, file)))); } catch { damaged.push(name); continue; }
    const draft = join(target, `partial-${name}`);
    await rm(draft, { recursive: true, force: true });
    try {
      await mkdir(draft);
      for (const [i, file] of SEALED.entries()) {
        await copy(join(out, name, file), join(draft, file));
        if (sums[i] !== await hashOf(join(draft, file))) throw new Error('a copy was not the same as the original. Is the other disk damaged?');
      }
      await rename(draft, join(target, name));
    } catch (e) {
      await rm(draft, { recursive: true, force: true, maxRetries: 5 }).catch(() => undefined);
      throw e;
    }
  }
  return damaged;
}
