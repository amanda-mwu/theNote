#!/usr/bin/env node
// What the owner of a pilot does once for its backups, and what Windows then does every day. Guide: docs/RECOVERY.md.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { KEEP_DAYS, backup, docker, encryptOld, sealedOnes } from './backup.mjs';
import { backupNotice, isFresh, load, when, reason, record, refuseKeyPlace, refusePlace, save } from './backup-care.mjs';
import { KEY_FILE, homeOf, keyName, keyText, newKey, parseKey, readKey, writeKey } from './backup-crypto.mjs';

const usage = `Usage: node scripts/auto-backup.mjs <command> [--pilot <name>]
  status                      the last backup, the last failure, the copies, the key, the daily run
  schedule on | off | status  Windows makes a backup every day while the computer is on. No administrator, no password
  run [--now]                 what Windows runs: one backup a day, nothing while the pilot is stopped. --now: also when today's is made
  key save <file>             writes a copy of the key, to be kept away from this computer
  key show                    shows the key once, to write it down
  key restore <file>          puts the key back, on this computer or a new one
  key new                     only when the key is lost and there is no copy: older backups can then never be opened
  offsite <folder> | off      every backup is also copied into this folder: a USB disk, or a folder that a cloud program copies
  days <1 to ${KEEP_DAYS}>               how long backups are kept
  encrypt [--remove]          encrypts backups from before the encryption, or only removes them`;

const root = resolve(import.meta.dirname, '..');
/** Windows looks every hour; one backup in this time is enough. So a computer that was off, or Docker that starts late, loses an hour. */
const ENOUGH = 20 * 3_600_000;
const say = (text) => console.log(text);

const last = (text) => text.trim().split('\n').at(-1);
/** Whether the server's database runs. Null when Docker does not, and so neither does the server. */
async function isRunning(container) {
  try { await docker(['version']); } catch (e) {
    if (/not installed/.test(e.message)) throw e;
    return null;
  }
  return last(await docker(['inspect', container, '--format', '{{.State.Running}}']).catch(() => 'false')) === 'true';
}

/** One daily run. A stopped server has not changed since the backup its stop made. Returns what happened, in a sentence. */
export async function run({ container, out, now = false, warn = say, running = isRunning, make }) {
  let result;
  try {
    const state = await running(container);
    if (!state) result = 'The pilot is stopped, so nothing has changed since its last backup. Nothing to do.';
    else if (!now && isFresh(load(container, 'record'), ENOUGH)) result = 'There is a backup of today already.';
    else {
      const made = await backup({ container, out, days: KEEP_DAYS, warn, ...(make && { make }) });
      result = made ? 'Backup made and checked.' : 'The server has no letters yet.';
    }
  } catch (e) {
    // A backup notes its own failure; this is also for whatever came before it.
    record(container, { failure: { at: new Date().toISOString(), reason: reason(e) }, look: { at: new Date().toISOString(), result: 'It failed.' } }, warn);
    throw e;
  }
  record(container, { look: { at: new Date().toISOString(), result } }, warn);
  return result;
}

// Windows' scheduled tasks ---------------------------------------------------------------------

function powershell(script, values) {
  if (process.platform !== 'win32') throw new Error('Only for Windows. Elsewhere let cron run this every hour: node scripts/auto-backup.mjs run');
  const r = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', `$ErrorActionPreference = 'Stop'; $ProgressPreference = 'SilentlyContinue'; ${script}`],
    { encoding: 'utf8', windowsHide: true, env: { ...process.env, ...values } });
  if (r.status !== 0) throw new Error(`Windows refused: ${(r.stderr || r.error?.message || '').trim().split('\n')[0]}`);
  return r.stdout.trim();
}
const taskName = (pilot) => `The Note backup (${pilot})`;
const taskArguments = (pilot) => `--headless "${process.execPath}" "${join(import.meta.dirname, 'auto-backup.mjs')}" run --pilot ${pilot}`;

function task(pilot) {
  const text = powershell(`$t = Get-ScheduledTask -TaskName $env:TASK -ErrorAction SilentlyContinue
    if ($t) { $i = $t | Get-ScheduledTaskInfo; @{ state = "$($t.State)"; arguments = $t.Actions[0].Arguments; next = $(if ($i.NextRunTime) { $i.NextRunTime.ToString('s') }); last = $(if ($i.LastTaskResult -ne 267011) { $i.LastRunTime.ToString('s') }) } | ConvertTo-Json -Compress }; exit 0`,
  { TASK: taskName(pilot) });
  return text ? JSON.parse(text) : null;
}
function schedule(pilot, what) {
  if (what === 'on') {
    // conhost keeps the window of the program from flashing up. Interactive: as this person, while signed in, so no password is stored.
    powershell(`$a = New-ScheduledTaskAction -Execute (Join-Path $env:SystemRoot 'System32\\conhost.exe') -Argument $env:TASK_ARGUMENTS -WorkingDirectory $env:TASK_FOLDER
      $t = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(1) -RepetitionInterval (New-TimeSpan -Hours 1)
      $s = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Minutes 30)
      $p = New-ScheduledTaskPrincipal -UserId ([Security.Principal.WindowsIdentity]::GetCurrent().Name) -LogonType Interactive -RunLevel Limited
      Register-ScheduledTask -TaskName $env:TASK -Description 'Encrypted backup of the pilot, once a day. Remove: node scripts/auto-backup.mjs schedule off' -Action $a -Trigger $t -Settings $s -Principal $p -Force | Out-Null`,
    { TASK: taskName(pilot), TASK_ARGUMENTS: taskArguments(pilot), TASK_FOLDER: root });
    if (!task(pilot)) throw new Error('Windows did not keep the task.');
    say('On. Windows looks every hour while you are signed in and makes one backup a day. The first look is in a minute.');
  } else if (what === 'off') {
    if (task(pilot)) powershell('Unregister-ScheduledTask -TaskName $env:TASK -Confirm:$false', { TASK: taskName(pilot) });
    if (task(pilot)) throw new Error('Windows did not remove the task.');
    say('Off. Backups are still made when the pilot starts and stops.');
  } else if (what === 'status') say(scheduleText(pilot));
  else throw new Error('Write on, off or status after schedule.');
}
function scheduleText(pilot) {
  if (process.platform !== 'win32') return 'Every day: not on this system.';
  return taskText(task(pilot), taskArguments(pilot));
}
export function taskText(t, expected) {
  if (!t) return 'Every day: OFF. Switch it on: node scripts/auto-backup.mjs schedule on';
  if (t.arguments !== expected) return 'Every day: ATTENTION, Windows still starts it from another place. Repeat: node scripts/auto-backup.mjs schedule on';
  if (t.state === 'Disabled') return 'Every day: OFF, it was disabled in Windows. Switch it on: node scripts/auto-backup.mjs schedule on';
  // Windows PowerShell writes {} for a time that is not there yet.
  const [last, next] = [t.last, t.next].map((time) => (typeof time === 'string' && time ? when(time) : null));
  return `Every day: on. Last look: ${last ?? 'none yet'}. Next: ${next ?? 'within the hour'}.`;
}

// Commands -------------------------------------------------------------------------------------

async function status({ pilot, container, out }) {
  const running = await isRunning(container).catch(() => null);
  const r = load(container, 'record');
  const settings = load(container, 'settings');
  const at = (x) => (x ? when(x.at) : 'never');
  say(`The pilot ${running ? 'runs' : 'is stopped. Nothing changes while it is, so no new backups are needed'}.
Last good backup: ${at(r.success)}. Encrypted backups here: ${(await sealedOnes(out)).length}, kept for ${settings.days ?? KEEP_DAYS} days.
Copies in another place: ${settings.offsite ? `${settings.offsite}, last ${at(r.copy)}` : 'none. A broken or stolen computer takes the backups with it: node scripts/auto-backup.mjs offsite <folder>'}
Copy of the key: ${r.key_saved ? `made ${at(r.key_saved)}` : 'NONE'}.
${scheduleText(pilot)}`);
  for (const line of backupNotice({ container, running })) say(`\n${line}`);
}

function key({ container, out }, what, file) {
  const home = homeOf(container);
  const saved = (k) => record(container, { key_saved: { at: new Date().toISOString(), key: keyName(k) } });
  if (what === 'restore' && file) {
    const found = existsSync(resolve(file)) ? parseKey(readFileSync(resolve(file), 'utf8')) : null;
    if (!found) throw new Error('There is no key in this file.');
    if (!writeKey(home, found).equals(found)) throw new Error('This pilot has another key already. Nothing was changed. For one restore, add --key <file> to that command instead.');
    saved(found);
    say('The key is back.');
    return;
  }
  const own = readKey(join(home, KEY_FILE));
  if (what === 'new') {
    if (own) throw new Error('There is a key already. Nothing was changed.');
    writeKey(home, newKey());
    record(container, { key_saved: undefined });
    say('A new key is made. Now keep a copy of it: node scripts/auto-backup.mjs key save <file>');
    return;
  }
  if (!own) throw new Error('There is no key yet. The first backup makes it.');
  if (what === 'save' && file) {
    refuseKeyPlace(file, { container, out });
    writeFileSync(resolve(file), `Key for the backups of The Note.
Keep this away from the computer and away from the backups. Whoever has both can read the letters; without this nobody can.
What to do with it: docs/RECOVERY.md, "After a lost computer".

${keyText(own)}
`, { flag: 'wx', mode: 0o600, flush: true });
    if (!readKey(resolve(file))?.equals(own)) throw new Error('The copy cannot be read again. Take another disk.');
    saved(own);
    say('Saved and read again. Now take it to another place than this computer.');
  } else if (what === 'show') {
    // Into a file or a log it must not go by accident.
    if (!process.stdout.isTTY) throw new Error('Only shown in a window. For a file: key save <file>');
    say(`Write this down, all of it, then close the window:\n\n${keyText(own)}\n`);
    saved(own);
  } else throw new Error(usage);
}

async function offsite({ container, out }, folder) {
  if (folder === 'off') {
    save(container, 'settings', { offsite: undefined });
    say('No more copies. Those that are there stay; delete them yourself.');
    return;
  }
  const place = resolve(folder);
  if (!existsSync(place)) throw new Error('There is no such folder. Connect the disk, or make the folder first.');
  refusePlace(place, { container, out });
  save(container, 'settings', { offsite: place });
  say(`From the next backup on, encrypted copies go to ${place}. The key does not: ${load(container, 'record').key_saved ? 'keep your copy of it somewhere else.' : 'save it somewhere else, or the copies are worthless: node scripts/auto-backup.mjs key save <file>'}
On a disk of this computer that no cloud program copies, they would be lost together with the computer.`);
}

async function main() {
  const { values, positionals: [command, what, file, ...more] } = parseArgs({ allowPositionals: true, options: { pilot: { type: 'string' }, out: { type: 'string' },
    now: { type: 'boolean' }, remove: { type: 'boolean' } } });
  const pilot = values.pilot ?? process.env.PILOT_NAME ?? 'the-note-pilot';
  if (!/^[a-z0-9][a-z0-9_-]*$/.test(pilot)) throw new Error('This is no name of a pilot.');
  const place = { pilot, container: `${pilot}-db-1`, out: resolve(values.out ?? join(root, 'backups', pilot)) };
  if (more.length) throw new Error('Too many words. Put a path with spaces in quotation marks.');
  if (command === 'run') say(await run({ ...place, now: values.now }));
  else if (command === 'status') await status(place);
  else if (command === 'schedule') schedule(pilot, what);
  else if (command === 'key') key(place, what, file);
  else if (command === 'offsite' && what) await offsite(place, what);
  else if (command === 'days') {
    const days = Number(what);
    if (!(Number.isInteger(days) && days >= 1 && days <= KEEP_DAYS)) throw new Error(`Between 1 and ${KEEP_DAYS} days. More would break the promise in docs/PRIVACY.md that deleted letters are gone from the backups by then.`);
    save(place.container, 'settings', { days });
    say(`From the next backup on, backups older than ${days} day(s) are removed, here and in the other place.`);
  } else if (command === 'encrypt') {
    const done = await encryptOld({ ...place, remove: values.remove, warn: say });
    say(`${done.length} ${values.remove ? 'removed' : 'encrypted, and the readable ones removed'}.`);
  } else {
    console.error(usage);
    process.exitCode = 2;
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  await main().catch((e) => { console.error(`Failed: ${reason(e)}`); process.exitCode = 1; });
}
