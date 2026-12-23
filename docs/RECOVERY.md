# Backup and recovery

| Situation | What to do |
|---|---|
| Person loses a phone | Sign in on the new one with an email code: letters, answers, archive, favourites, people and stamps return. Drafts and unsent letters lived only on the lost phone. Settings › Account › Signed-in devices ends the old session, which also wipes that phone at its next contact. |
| Person loses the email address | Cannot be recovered in the app. Change the address while still signed in, or support verifies the person by hand (process to be decided by the owner). |
| Local database damaged or key lost | The app deletes the local copy and downloads everything again. Drafts and unsent letters are lost. |
| Bad migration | Stop, take a backup, write a reversing migration. See `DATABASE.md`, "Rolling back". |
| Data loss on the server | Restore the newest backup into a **new** project first, compare, then switch. |

## Backups of the hosted project
- Supabase's daily backups need a paid plan. The free plan has none: run an encrypted dump at least daily once real people use the app.
  `supabase db dump --linked --data-only -f backup.sql`, encrypt it, store it away from the project, and never commit it.
- Keep backups no longer than 7 days, including your own dumps: the privacy policy promises that deleted data clears from backups in about 7 days.
- **After any restore, delete again** every account deleted since the backup was taken. Keep a list of deleted user ids with dates outside
  the database for the backup period (ids only).
- After a restore, sync positions can go backwards. Raise every mailbox counter above its old value or have all sessions sign in again
  (`delete from auth.sessions`), which makes phones download from the start.
- Practise a restore into a scratch project before launch and every quarter. **Not yet practised on a hosted project.**
- **Check the sign-in protections after a restore or move.** Triggers on `auth.users` can be missing in the new project, and one of them blocks
  account takeover by password and stored phone numbers. This must list `no_password`, `keep_refused`, `follow_address` and `forget_users` on
  `auth.users`, and `no_phone` on `auth.identities`:
  `select tgname from pg_trigger where tgrelid in ('auth.users'::regclass, 'auth.identities'::regclass) and not tgisinternal;`
  Then try to sign up with a password over the API and to sign in with it: the second step must fail.
