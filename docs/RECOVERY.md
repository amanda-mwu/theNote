# Backup and recovery

| Situation | What to do |
|---|---|
| Person loses a phone | Sign in on the new one with an email code: letters, answers, archive, favourites, people and stamps return. Drafts and unsent letters lived only on the lost phone. Settings › Account › Signed-in devices ends the old session, which also wipes that phone at its next contact. |
| Person loses the email address | Cannot be recovered in the app. Change the address while still signed in, or support verifies the person by hand (process to be decided by the owner). |
| Local database damaged or key lost | The app deletes the local copy and downloads everything again. Drafts and unsent letters are lost. |
| Bad migration | "A migration went wrong" below. |
| Data loss on the server | "Restoring" below. Always into an **empty** server, never over the damaged one: that one may still be needed. |

## Backups
For a server that runs in Docker on this computer. The scripts reach the database only through `docker exec`.

```
node scripts/backup.mjs create  [--container <name>] [--out <folder>]
node scripts/backup.mjs ids     [--container <name>] [--out <folder>]
node scripts/restore-check.mjs <backup folder> [--container <name>] [--ids <ids file>]
node scripts/restore-check.mjs --exercise
```

- The default container is `supabase_db_the-note`, the default folder `backups/`. The pilot's is `the-note-pilot-db-1`; its start and stop make backups.
- A backup is a folder: `data.dump` (all of `private`, `app`, `public` and `auth`, taken in one instant while people go on writing) and
  `manifest.json` (counts and hashes of every table, every definition and right, what each phone would receive).
- `private.settings` holds the **hashing key**. Without exactly that key, open invitations, refused addresses, age locks and
  enrolments no longer match anything. It is in every backup, and a restore replaces the new server's own key with it.
- **Not in a backup:** drafts and unsent letters (phones only), signing keys, SMTP and CAPTCHA settings, scheduled jobs, webhooks.
- `restore-check` loads the backup into a throwaway server, in memory, and compares. A backup that was never restored is only a hope: check
  one after every change of the database, and every quarter.

**Protecting the files.** A backup contains everybody's letters in plain text, addresses, reports, sign-in tokens and the hashing key.
- `backups/` is ignored by Git. Never commit, mail or upload a backup unencrypted, and keep it out of synchronised folders.
- Keep the computer's disk encrypted (BitLocker, FileVault). Encrypt every copy that leaves it, for example with `age`, and keep that key somewhere else.
- Delete backups and id lists after **7 days**: the privacy policy promises that deleted data is gone from backups by then. `create` names older ones, it does not delete them.

## Restoring
1. Stop the app's access to the damaged server and leave it as it is. Take a last backup of it if it still answers.
2. Choose the newest good backup and run `restore-check` on it.
3. Start an empty server with the same migrations. Nobody may be able to reach it yet. It must have **no accounts**; anything else is refused.
4. `node scripts/backup.mjs restore <backup folder> --container <name>`. All of it is loaded, or nothing. Then it is compared with the manifest.
5. **Delete again who had left**, and sign everybody out:
   `node scripts/backup.mjs after-restore <backup folder> <ids file> > after.sql`, read it, and run it as `postgres` with `psql -v ON_ERROR_STOP=1`.
6. Check the sign-in protections (below), then let people in. They sign in again and their phones download everything.

**Why everyone signs in again.** A session ended since the backup, perhaps on a stolen phone, would be valid again, and sync positions went
backwards. Signing out makes phones start from nothing; unsent letters on them are lost. The SQL first notes when each person was last here, or
the daily clean-up would delete child accounts whose last sign-in is over a year ago although they are in use.

### People who left after the backup
A restore brings their account and letters back, which breaks our promise. So:
- `ids` writes a list of account ids, nothing else. Whoever is in the backup but not in a **later** list has left. `manifest.json` of a later
  backup works as a list too. Make one often, hourly on a real server, and keep it away from the server.
- **The list has to be from before the data was lost.** After a loss, the lost people look exactly like people who left. The command prints how many
  it found; compare that with what you expect. It refuses an empty list, one older than the backup and one from another server.
- The deletion is the app's own (`private.delete_account`): letters go from both mailboxes. A child account leaves its address locked for 12 months,
  also if it was the guardian who deleted it; the list cannot tell the difference.
- Someone who left after the last list comes back unnoticed. If they wrote to support, delete them by hand.

### Other decisions a restore takes back
Everything since the backup is undone, also these, and no list exists for them. Ask people to look, and repeat what is known from other places:
- blocks, removed connections, letters people had deleted, changed addresses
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
- Supabase's daily backups need a paid plan and are restored in the dashboard. On the free plan, make an encrypted dump at least daily yourself:
  `pg_dump` 17 against the direct connection, with the schemas and options in `scripts/backup.mjs`. The scripts themselves only talk to Docker.
- Restore into a **new** project: `supabase db push` first, then the data as `postgres` with `session_replication_role = replica`. `restore` does the same,
  including emptying the tables that the migrations fill.
- Only the project's own settings make it complete: repeat `DEPLOYMENT.md` part 2, steps 4 to 7 (auth settings and hook, SMTP, CAPTCHA, clean-up job,
  alert webhook), and give the app the new address and key. A new address needs a new app version, unless a custom domain is used.
- The auth service there may be newer than the one in the backup. Its columns are matched by name; try it on a scratch project.
- **Check the rights and the sign-in protections after a restore or move.** The first must return nothing, the second `no_password`, `keep_refused`,
  `follow_address` and `forget_users` on `auth.users`, and `no_phone` on `auth.identities`:

```sql
select p.oid::regprocedure from pg_proc p where pronamespace = 'public'::regnamespace and has_function_privilege('anon', p.oid, 'execute');
select tgrelid::regclass, tgname from pg_trigger where tgrelid in ('auth.users'::regclass, 'auth.identities'::regclass) and not tgisinternal;
```
  Then try to sign up with a password over the API and to sign in with it: the second step must fail.

## The exercise
`node scripts/restore-check.mjs --exercise` takes about 15 seconds and needs the local server, Docker and the Supabase command line. It makes synthetic people whose data
fills every table, backs up, deletes one account, and restores into a server of its own with `supabase db push`. There it compares every table and
definition, what each phone receives and who may see what; signs in through the real auth service; breaks the copy in 17 ways that must all be
noticed; lets a migration fail half way; and repeats the deletion. People, copy and backup are removed at the end; `--keep` leaves the backup.

Last run on 2026-12-23, Postgres 17.6 and Auth 2.195.0 in Docker on Windows: 50 tables, 514 rows, 1,026 definitions and rights, 15 phones, all the same.
Its first run found that a plain Supabase server let signed-out visitors call every function, which the command line's local server hides.
