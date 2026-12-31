# Backup and recovery

| Situation | What to do |
|---|---|
| Person loses a phone | Sign in on the new one with an email code: letters, answers, archive, favourites and people return. Drafts and unsent letters lived only on the lost phone. Settings › Account › Devices ends the old session, which also wipes that phone at its next contact. |
| Person loses the email address | With a recovery code that was made in time and has waited its 7 days: the account moves to a new address, from the sign-in screen. Without one there is no way back, and the app says so: support checks nobody's identity by hand (`DECISIONS.md`, 37). While both mailboxes still work: Settings › Account › Email. |
| Local database damaged or key lost | The app builds a new local file, copies drafts and unsent letters that can still be read, switches over, and only then deletes the old one. Everything else is downloaded again. If that can't be finished, the old file stays and the next start tries again. Without the key nothing in it can be read. |
| Bad migration | "A migration went wrong" below. |
| The computer with the pilot is lost or broken | "After a lost computer" below. |
| Data loss on the server | "Restoring" below. Always into an **empty** server, never over the damaged one: that one may still be needed. |

## The pilot's backups, for its owner
Type the commands in a terminal in the project's folder.

**What happens by itself.** Every start and stop of the pilot makes a backup, encrypts it, reads all of it again and only then removes those older than
7 days. No readable letter is written to the disk for this. A stopped pilot does not change, so it needs no new ones.

**What you do once:**
1. **Keep a copy of the key somewhere else.** The key is made with the first backup and lies only on this computer. **Without a copy, every backup is
   worthless once the computer is lost, also the ones on another disk.** Put in a USB stick, then
   `node scripts/auto-backup.mjs key save E:\the-note-key.txt` (with the letter of your stick). Or write it on paper: `node scripts/auto-backup.mjs key show`.
   Keep it with your documents, not with the backups: whoever has both can read the letters.
2. **Name a second place for the backups:** another USB disk, or a folder that a cloud program copies.
   `node scripts/auto-backup.mjs offsite "F:\Backups"`. Only encrypted files go there, never the key. If the disk is not connected, you are told, the backup here
   is made anyway, and the next one with the disk makes up for it. Connect it at least once a week: old copies on it are removed only then.
3. **Let Windows do it every day:** `node scripts/auto-backup.mjs schedule on`. No administrator and no password. While you are signed in, Windows looks every
   hour whether today's backup is there; so nothing is missed when the computer was off. `schedule off` removes it.
4. If you are told that older backups are not encrypted: `node scripts/auto-backup.mjs encrypt`, or the same with `--remove` to delete them.

**Now and then:** `node scripts/auto-backup.mjs status`. It shows the last backup and copy, and warns when one failed or when the pilot ran for more than 2 days
without. Windows shows no message by itself, so look once a week.

### After a lost computer
You need the copy of the key and the disk or folder with the copies. Without the key nothing can be done.
1. On the new computer install Docker Desktop and Node.js 24, and get the project from GitHub.
2. Put the key back: `node scripts/auto-backup.mjs key restore E:\the-note-key.txt`
3. In the folder with the copies, take the newest folder below `the-note-pilot`; its name is the date. Try it out:
   `node scripts/restore-check.mjs "F:\Backups\the-note-pilot\<newest>"`. The last line has to be "The backup can be restored."
4. Turn the phones' Wi-Fi off. Run `START-THE-NOTE.ps1`. When it asks whom to invite, press Enter.
5. `node scripts/backup.mjs restore "F:\Backups\the-note-pilot\<newest>" --container the-note-pilot-db-1`
6. `node scripts/backup.mjs after-restore "F:\Backups\the-note-pilot\<newest>" --container the-note-pilot-db-1 --run`
7. Run `START-THE-NOTE.ps1` again: it checks the server and that only invited people can join.
8. The new computer has a new certificate and signing key: run `BUILD-ANDROID-TEST.ps1`, remove the old app from the phones, install the new one, sign in.
   Drafts and unsent letters on the phones are lost with the old app.
9. Repeat 2 and 3 of "What you do once".

What was written after the last copy is gone, and what was deleted or changed after it is back: read "Other decisions a restore takes back".

## The scripts
For a server that runs in Docker on this computer. They reach the database only through `docker exec`.

```
node scripts/backup.mjs create  [--container <name>] [--out <folder>] [--keep <number>]
node scripts/backup.mjs check   <backup folder> [--key <file>]
node scripts/backup.mjs ids     [--container <name>] [--out <folder>]
node scripts/restore-check.mjs <backup folder> [--key <file>] [--ids <ids file>]
node scripts/restore-check.mjs --exercise
```

- The default container is `supabase_db_the-note`, the default folder `backups/`. The pilot's is `the-note-pilot-db-1`, with `backups/the-note-pilot`.
- A backup is a folder. `data.enc` holds all of `private`, `app`, `public` and `auth`, taken in one instant while people go on writing. `manifest.enc` holds counts and
  hashes of every table, every definition and right, and what each phone would receive. `about.json` is readable: the date, and which server and key. A folder called
  `partial-…` was interrupted and is no backup; it goes after a day. Older backups, `data.dump` and `manifest.json`, are not encrypted and can still be restored.
- **Encryption:** AES-256-GCM from Node, in segments, laid out like Google Tink's streaming format; each file has its own derived key and random nonce. Changed, cut, reordered or
  exchanged files are refused. The key is in `.pilot/<name>/backup.key`. When it is missing while there are encrypted backups, the next backup fails instead of making a new key.
- `check` decrypts and compares everything and needs neither server nor Docker. (Docker for one that is not encrypted.)
- `private.settings` holds the **hashing key**. Without exactly that key, open invitations, invited and refused addresses, recovery codes, age locks and
  enrolments no longer match anything. It is in every backup, and a restore replaces the new server's own key with it.
- **Not in a backup:** drafts and unsent letters (phones only), signing keys, certificates, SMTP and CAPTCHA settings, scheduled jobs, webhooks.
- `restore-check` loads the backup into a throwaway server, in memory, and compares. A backup that was never restored is only a hope: check
  one after every change of the database, and every quarter. It needs only the folder, the key, this checkout and Docker, not the server the backup came
  from. The backup names the versions of Postgres and the auth service; missing ones are downloaded. Backups from before 2026-12-23 name none:
  add `--container <name>` if that server still exists, or else the pilot's present versions are used.

**How long they are kept.** The privacy policy promises that deleted data is gone from backups after **7 days**. The pilot's go by age, in both places;
`node scripts/auto-backup.mjs days <1 to 7>` makes it shorter. `create` alone names older ones and deletes only with `--keep 14`: then the newest 14 of this server stay. Only our own
files are removed, and in each place only when a backup that stays there was just opened and checked. So the last good copy stays past its 7 days until a newer good one
is there, and copies from before a `key new` count as unreadable. When none in the other place can be opened, nothing there is removed and you are told. A folder called `deleted-…` could not be removed completely; the next backup tries again.
Nothing is removed while no backup is made: not while the pilot is stopped, and not on a disk that is not connected. Delete id lists yourself.
A backup dated in the future, by a clock that ran ahead, goes 7 days after that was noticed. For a restore, don't take it for the newest.

**Protecting the files.** Keep the computer's disk encrypted (BitLocker): the key lies beside the backups there. `backups/` and `.pilot/` are ignored by Git.
An id list is not encrypted; it holds random ids only.

## Restoring
1. Stop the app's access to the damaged server and leave it as it is. Take a last backup of it if it still answers.
2. Choose the newest good backup and run `restore-check` on it. If the key is not on this computer, add `--key <file>` to every command.
3. Start an empty server with the same migrations. Nobody may be able to reach it yet. It must have **no accounts**; anything else is refused.
   For the pilot: `node scripts/pilot.mjs erase --yes` if the damaged one is still there and no longer needed, then `node scripts/pilot.mjs start`, with the
   phones out of the Wi-Fi. The new server has new keys: build the app again and install it over the old one. `erase` keeps the backup key and the
   signing key for that. If the whole folder `.pilot` was lost, Android refuses until the old app is removed, and unsent letters on that phone go with it.
4. `node scripts/backup.mjs restore <backup folder> --container <name>`. All of it is loaded, or nothing. Then it is compared with the manifest.
   The old server is not needed for this. For the pilot, start it once more after step 5: that sets and checks its rules (invited adults only).
   It stops before loading anything when the server has other migrations than the backup:
   - **The server has newer ones.** Safest: move the files it names out of `supabase/migrations`, start an empty server, restore, move them back and apply them (the
     pilot does that at the next start, after a backup of its own). Or repeat the command
     with `--accept-newer`, **only if the files add no rows to existing tables, fill no columns and change no existing rows**: what they did to existing data is
     not done to the restored data. The backup's data is still compared completely. Rows that are gone and new columns that hold only a default, or nothing, are listed
     as a warning, and the command ends with code 2; if the files put something there, erase the server and take the safe way. A file that changes existing rows cannot
     be noticed. New switches in `private.settings` keep what the empty server has. When the files filled a new table that refers to an older one, or removed a table or column that the backup
     has, only the safe way works, and the command says so before loading anything. **That holds for every backup from before `20261224000100_stamps_are_decoration`.**
   - **The server lacks some.** Use the version of this project that the backup was made with, or a later one.
5. **Delete again who had left**, and sign everybody out:
   `node scripts/backup.mjs after-restore <backup folder> <ids file> --container <name>` prints the SQL; read it, then repeat with `--run`.
   Without an id list, leave it out: everybody is still signed out, but whoever left after the backup is back.
6. Check the sign-in protections (below), then let people in. They sign in again and their phones download everything.

**Why everyone signs in again.** A session ended since the backup, perhaps on a stolen phone, would be valid again. Sync positions also went
backwards: a phone that is ahead of its mailbox is told so and downloads everything again by itself, but one that comes back only after its
mailbox has grown past that point would miss letters. Signing out covers both; unsent letters on the phones are lost. The SQL first notes when each person was last here, or
the daily clean-up would delete child accounts whose last sign-in is over a year ago although they are in use.

### People who left after the backup
A restore brings their account and letters back, which breaks our promise. So:
- The server notes the id and date of every account that ends, for 35 days (`private.deletions`). `ids` writes these and the ids of all accounts to a
  file, and who moved with a recovery code and when; no addresses. The folder of a later backup works as a list too. Make one often, hourly on a real server, and keep it away from the server.
- **If the damaged server still answers, take a last list from it.** Whoever is in the backup and noted as deleted is deleted again. Accounts that are
  missing without a note were lost, not left: the command counts them, and the restore brings them back. It refuses a list that is
  older than the backup, more than 35 days newer, or from another server.
- If accounts were deleted by mistake, the notes include them. Take them out of the SQL before running it.
- The deletion is the app's own (`private.delete_account`): letters go from both mailboxes. A child account leaves its address locked for 12 months,
  also if it was the guardian who deleted it; the list cannot tell the difference.
- Someone who left after the last list comes back unnoticed. If they wrote to support, delete them by hand.

### People who moved to another address after the backup
- **With a recovery code, and the list says so:** the old address, whose mailbox they had lost, is closed again. The code they had at the time of the backup works
  again, so they move once more from the sign-in screen. If they made that code only after the backup, there is no way back: support gives no account back by hand (decision 37). Frequent backups keep that gap small.
- **Without a list, or with an ordinary change of address:** they are back at the old address, and nobody is told. Ask them.
- A recovery code that was still in its 7 days of waiting starts them again. Its owner may have ended it because a thief had made it; now every phone shows it once more.
  A working code that was removed or replaced after the backup works again. Whoever did that has to make a new one.

### Other decisions a restore takes back
Everything since the backup is undone, also these, and no list exists for them. Ask people to look, and repeat what is known from other places:
- blocks, removed connections, letters people had deleted
- invitations to a private server that were withdrawn: `after-restore` says how many unused ones are back
- a guardian's withdrawn consent and refused requests
- suspensions, removed letters, legal holds and new reports. **Moderators repeat these from their own notes before anyone is let in.**

## A migration went wrong
- **It failed.** Nothing is left of it: `supabase db push` and the pilot's start run a file as one transaction. Correct the file and push again. This does not
  hold for statements that cannot run in a transaction (`create index concurrently`); give such a one its own file.
- **It was applied, but is wrong.** Never edit it. Write a new migration that reverses it. An older app must keep working in between.
- **It destroyed data.** A reversing migration does not bring rows back. Restore the backup from before it into an empty server with the
  migrations **up to that backup**, copy the lost rows from there or switch over. So: a backup before every migration that deletes or rewrites rows.

## Hosted project
**Not yet practised on a hosted project.** What is different there:
- Supabase's daily backups need a paid plan and are restored in the dashboard. On the free plan, make an encrypted dump at least daily yourself (these scripts cannot do it yet):
  `pg_dump` 17 against the direct connection, with the schemas and options in `scripts/backup.mjs`. The scripts themselves only talk to Docker.
- Restore into a **new** project: `supabase db push` first, then the data as `postgres` with `session_replication_role = replica`. `restore` does the same,
  including emptying the tables that the migrations fill.
- Only the project's own settings make it complete: repeat `DEPLOYMENT.md` part 2, steps 4 to 7 (auth settings and hook, SMTP, CAPTCHA, clean-up job,
  alert webhook), and give the app the new address and key. A new address needs a new app version, unless a custom domain is used.
- The auth service there may be newer than the one in the backup. Its columns are matched by name; try it on a scratch project.
- **Check the rights and the sign-in protections after a restore or move.** The first must return exactly `mailbox_look(text)`, the second `no_password`, `no_user_metadata`,
  `keep_refused`, `follow_address` and `forget_users` on `auth.users`, `no_phone` and `no_identity_metadata` on `auth.identities`, and `no_stale_code` on `auth.one_time_tokens`:

```sql
select p.oid::regprocedure from pg_proc p where pronamespace = 'public'::regnamespace and has_function_privilege('anon', p.oid, 'execute');
select tgrelid::regclass, tgname from pg_trigger where tgrelid in ('auth.users'::regclass, 'auth.identities'::regclass, 'auth.one_time_tokens'::regclass) and not tgisinternal;
```
  Then try to sign up with a password over the API and to sign in with it: the second step must fail.

## The exercise
`node scripts/restore-check.mjs --exercise` takes about 25 seconds and needs Docker and the Supabase command line. It starts a server of its own and makes synthetic
people whose data fills every table, backs up, deletes one account and moves another with a recovery code. Then that server and its secrets are removed. From the
encrypted folder and the copy of the key alone it restores into a second server with `supabase db push`. There it compares every table and
definition, what each phone receives and who may see what; signs in through the real auth service; breaks the copy in 20 ways that must all be
noticed; lets a migration fail half way; repeats the deletion and closes the old address; and restores a backup in the older, readable form. Everything is removed at the end; `--keep` leaves the backup.

`npm run test:scripts` breaks the files, the key, the copies and the writing itself. A really full disk needs a small one: name its folder in `SMALL_DISK`, for example a `tmpfs` of 1.5 MB in a container.

Last run on 2026-12-24, Postgres 17.6 and Auth 2.195.0 in Docker on Windows: 50 tables, 210 rows, 1,068 definitions and rights, 8 phones, all the same.
Its first run found that a plain Supabase server let signed-out visitors call every function, which the command line's local server hides.
