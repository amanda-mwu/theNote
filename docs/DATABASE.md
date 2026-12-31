# Database

Postgres 17 on Supabase. What the functions do is in `CONTRACT.md`; this is how the database keeps those promises.

## Layout

| Schema | Holds | Reachable through the API |
|---|---|---|
| `public` | Only the functions in the contract | Yes |
| `private` | All tables, types and helpers | No |
| `app` | The sign-up hook `before_user_created` | No, auth service only |

| Migration | Topic |
|---|---|
| `…0100_schema` | Types, tables, constraints, indexes, limits |
| `…0200_helpers_and_rls` | Caller check, ages, text, triggers on the auth tables, locks, rate limits, tombstone triggers, policies |
| `…0300_account` | Status, profile, preferences, sessions, `sync_account` |
| `…0400_people` | Requests, invitations, connections, blocks, reports, appeals |
| `…0500_letters_and_sync` | Sending, answering, private state, `sync_letters` |
| `…0600_family` | Consent, enrolment, guardian controls, store age signal, sign-up hook |
| `…0700_moderation_retention_deletion` | Export, deletion, moderation, `purge_expired` |
| `…0800_earlier_addresses` | The age lock also covers addresses used before |
| `…0900_private_registration` | Invited addresses only, adults only: two switches, off by default |
| `…1000_recovery_code` | Back to an account without its mailbox: the code, the way in for a new address, the move |
| `…1100_text_only_and_cleanup` | Refuses control characters, common data URLs and oversized input; the clean-up leaves busy rows for the next day and removes used sign-in tokens |
| `…1224000100_stamps_are_decoration` | Drops giving days, collected stamps and the preferred stamp. The type `private.stamp` lists the designs; every letter keeps its own |
| `…1230000100_mailbox_key` | The key with which the iPhone's mailbox looks, and the only function for visitors |

Main tables: `profiles`, `connections` (one row per pair, replaced when they reconnect), `requests`, `retired_note_ids`, `letters` and `answers` (content), `mailbox` (one row
per person per letter: private state or tombstone), `mailbox_counters`, `consents`, `enrollments`, `reports`,
`appeals`, `refused_addresses`, `age_locked_addresses`, `invited_addresses`, `recovery_codes`, `mailbox_keys`, `deletions`, `notices`, `audit`.
`settings` is one row: environment, terms version, hashing key, consent provider, oldest app version that still works, who may register.

## Access
- Row-level security is on everywhere. `anon` and `service_role` have no table rights; `authenticated` can only read, only its own rows,
  and only in the tables that `sync_*` needs. A sender has no route to the recipient's `mailbox` row.
- Every function has an empty `search_path`. Execute is revoked from `public` by default, also for future functions; each migration
  grants its own.
- `require_caller` runs first in every function: live `auth.sessions` row, profile, not suspended, consent for a child.
- **The one exception is `mailbox_look`, the only function `anon` may call.** It checks the same by itself, because `require_caller` settles birthdays and a look may write
  nothing: the key's session is there, belongs to the same person and is not past its time; the person is active and not a child today (`band_now`). It is `stable`, so the API runs it in a
  transaction that cannot write. Its migration, `access.test.mjs`, the start of the pilot and the restore check refuse any other function for visitors.
- `mailbox_keys` has one row for each session at most: session, person, keyed hash. It refers to `auth.sessions` and goes with the session, also when the auth service ends it.
- What must stay hidden is decided in `private.people_view`: a request that reaches nobody has `to_id` null, and a declined or
  blocked one keeps showing as pending.
- `requests.target_id` is whom a request was meant for, also when it never arrived. Rule for new code: **what the target sees depends on
  `to_id`, what the sender's side sees or loses depends on `target_id`**, and `target_id` is never returned. The sender's side includes a
  child's guardian: their own "no" is `from_refused_at`, because `declined_at` would show them the other person's.
- `retired_note_ids` remembers whose an old Note ID was, for the same reason: a request to it reaches nobody but is settled with that person.
  Such an ID is never given to anyone else. It goes with the account. Only an ID that never belonged to anyone, or whose owner left, has no target.
- An ended connection keeps the name and picture both people had at that moment (`freeze_names`, on `connections`); a block keeps
  them for the list of blocked people. Reconnecting makes a new row: new id, current names, no nickname or label from before.
- A connection to a suspended person looks ended in every reply (`sees_active`) and comes back when the suspension is lifted.
- A request from a suspended person is hidden from the person it went to and from their guardian, and `accept_request` answers `not_found`, as for a
  cancelled one. A request to a suspended person looks to the sender like any other that waits. What both had already accepted takes effect when
  the suspension is lifted (`finish_waiting`).
- Names, nicknames and labels go through `clean_line`: nothing invisible, spaces collapsed. `cleanName` and `checkName` in `src/domain/text.ts` are the
  same rule. It does not find letters of different alphabets that look alike.
- An ended connection the caller has no letters of is `not_found` everywhere (`sees_connection`), before and after purge. Any other
  answer would show whether the other person kept the letters.
- An enrolment is only an offer. The account holder links it, with `create_profile` or `accept_guardian`; nothing else does. While
  the account belongs to an earlier guardian, only that guardian's offers count, until `child_release`. A guardian who is suspended
  or turned out to be a minor can still release; they find the child in `my_status`, which has the same `children` as `sync_account`.
- Linking also needs the pairing code. It is stored readable, because the guardian can look it up again, and only in
  `enrollments.pairing_code`: the constraint there allows none once a child has joined or after five wrong tries. `pairing_ok`
  counts every miss with the enrolment locked, so tries sent together count one by one.
- A child account that is deleted by its holder or by purge leaves hashes in `age_locked_addresses`, of its address and of the one the guardian
  enrolled; `create_profile` then refuses teens and adults with them. An adult whom a store signal lowered to teen leaves one that refuses
  adults only (`max_band`). It goes when a child joins with a guardian (the account itself says so from then on), when an age appeal is accepted, or after
  12 months. `child_delete` leaves none. It does not end at the 13th birthday: that would mean keeping the birth month of a child who left.
- The same accounts leave such a hash when they change their address, for 12 months from that day. While the account exists, `user_id` says whose it is:
  an accepted appeal, the birthday or `child_delete` removes them all, and a new signal tightens them. Afterwards nothing links them.
  Somebody who is lowered only **after** changing the address keeps the earlier one free; closing that would mean keeping the earlier addresses of every adult.
- Whether an address is refused is checked in `create_profile`, after the emailed code, so nobody can test other people's addresses.
- `redeem_invitation`, `create_profile` and `accept_guardian` return a wrong code with HTTP status 400 instead of raising it, so that the attempt stays counted.
  `supabase-js` shows an ordinary error. **Direct SQL callers get the error object as a value.**

## The auth service
Supabase Auth writes to the same database and has its own public endpoints, whatever our functions allow. Triggers on its tables hold
for all of them, for the dashboard and for SQL:

| Trigger | Does |
|---|---|
| `no_password` | Blanks the password on every insert and update. The review account keeps the one an administrator set in SQL, whatever the auth service is asked. Blanks phone numbers for everyone. For two seconds after a recovery, refuses what the auth service writes to that account |
| `no_stale_code` (on `auth.one_time_tokens`) | Refuses a code for an address the account neither has nor is changing to, and with it the whole request |
| `no_user_metadata`, `no_identity_metadata` (on `auth.identities`) | Keep only `age_band` and the two `…_verified` flags of what the client sent; the identity also its own id and address |
| `no_phone` (on `auth.identities`) | Refuses the copy of a phone number there, which undoes the whole request |
| `keep_refused` | Keeps the hashed address of a suspended person who is deleted, so that it cannot get a profile again |
| `follow_address` | Updates the address kept with a `child_safety` report when that person changes theirs; locks the earlier address of an account under the age lock |
| `forget_users` | Notes the id in `private.deletions`; removes the person's rows from `auth.audit_log_entries` |

`postgres` may create triggers on `auth.users`, `auth.identities` and `auth.one_time_tokens` but not drop or disable them, so a later migration changes the function instead.
After restoring into another project, check that all eight exist: they belong to the `auth` schema, which dumps usually leave out.

**Review account** (app store reviewers cannot read a mailbox). Sign up with a code and create the profile in the app, then run in the
SQL editor, with a long random password:

```sql
update auth.users set raw_app_meta_data = raw_app_meta_data || '{"review": true}',
  encrypted_password = extensions.crypt('<password>', extensions.gen_salt('bf')) where email = '<address>';
```
Its password then signs in, and for 10 minutes counts as a fresh code. Only the same statement changes it. End it by removing the flag, which also clears the password:
`update auth.users set raw_app_meta_data = raw_app_meta_data - 'review' where email = '<address>';`

**A recovery writes to the auth tables itself** (`finish_recovery`), because Auth changes an address only with a code from the old mailbox, or through its
administration, which could not happen together with the rest. In one transaction it removes the temporary sign-up (`auth.users` and what hangs on it) and changes for the account:
- `auth.users`: `email`, `email_confirmed_at`, `updated_at`; emptied: `confirmation_token`, `recovery_token`, `recovery_sent_at`, `reauthentication_token`,
  `reauthentication_sent_at`, `email_change`, `email_change_token_new`, `email_change_token_current`, `email_change_confirm_status`, `email_change_sent_at`
- `auth.identities`: `identity_data` (address, verified), `updated_at`
- all rows of the account in `one_time_tokens`, `flow_state`, `sessions` and `refresh_tokens` are deleted.

Auth reads a person, sends a mail and only then writes. What it had begun before the move could land on the moved account. Two guards refuse it:
`no_password` everything within two seconds, and `no_stale_code` a code for the old address however late it comes, also a change of address by an old session. The second one
needs **secure email change** (`double_confirm_changes`) switched on, as here and on the pilot server: only then does Auth also write a code for the current address.
Tested with Auth v2.195.0 on the local stack; **on hosted Supabase untested**. Try it there before relying on it, and again after an update of Auth. Second factors and
passkeys are not used; whoever switches them on must remove them here too.

**Restoring a backup from before a recovery** brings back the old address and the used code, which then works again at once. The same goes for a code that was removed or
replaced since. The person removes it in the app, which ends it immediately; only making a new one would leave the old one working for 7 days.

**Accepted: any open session can remove the recovery codes, and no phone is told.** The settings show that there is none. Asking for a mailed code first would keep
somebody whose mailbox is gone from ending a code that a thief made.

**Accepted: a right code can cause mail to strangers.** Whoever holds a working code can bring in ten new addresses a day, and Auth keeps each as an unconfirmed sign-up for up
to 24 hours. During that time it mails that address again when asked, without the code, within its own limits. Such a sign-up gets no account and no letters. It needs a code of an account first.

## Private registration
As the owner of the database (`postgres`), in SQL; what it does is in `CONTRACT.md`:
```sql
update private.settings set registration = 'invited', adults_only = true;
select private.invite_address('<address>');    -- invited | already_invited | has_account
select private.withdraw_address('<address>');  -- true when there was an unused one
select private.invited_count();                -- unused ones
```

## Locks
Always in this order, so that nobody waits in a circle:
1. the address (advisory, `lock_address`)
2. sign-in records (`auth.users`) by id, where they are needed
3. people (`profiles` rows by id, `private.lock_people`)
4. request, invitation, letter or report
5. mailbox counters by owner

The auth service sets the order of 2 and 3: a change of address, or removing a user, holds the sign-in record and only then reaches the profile.
So **nothing may ask for a sign-in record once it holds a profile**. Inserting a row that refers to a person counts as holding that profile; reading a
sign-in record without a lock is always fine. After waiting, functions read again before they decide.

- Whatever changes several people (deletion, consent, suspension, age) uses `private.lock_with_related`, which takes 2 and 3.
- A birthday is settled at the start of whatever the person does that day (`update_band`), so it takes everybody the rest of the call may need at once.
- A `child_safety` report takes the sign-in records before anything else, also before the reporter's own birthday.
- The daily clean-up waits only once, at its start, for the children whose accounts are over, in the order above and holding nothing else. After that it
  leaves what is busy for the next day: `private.purge_rows` skips locked rows and gives up on a table after 10 ms when something that hangs on its rows is locked;
  an account gets 200 ms. The database looks for circles after a second. Use `purge_rows` for every new period.
- A recovery takes the new address, both sign-in records and the profile, and only then trusts the code it had read.
- `create_mailbox_key` takes the session first, holding nothing, then an advisory lock for that person. Whoever ends a session reaches its key only after the session.
- The rate limit (advisory, per person and action) belongs to one person only. It is counted after 3; `send_letter` and `send_answer` take it before 3.

**What is left.** On the day someone's age group changes, their first call locks everybody they know, and may then need a stranger: whose invitation or Note ID
they use, or a new guardian. If that person is busy with a friend of theirs at that moment, both wait for each other. After a second the database undoes one of
the two calls completely (error `40P01`, HTTP 500) and the other goes on. Making the same call again is always safe. A test provokes it.

## Sync
Each mailbox has a counter. Every change to a mailbox row takes the next position, and the counter row stays locked until commit, so
positions become visible in order. A reader pages by `(owner_id, seq)`; the cursor is the last position seen. Nothing can appear
behind it, and a long transaction elsewhere does not delay anyone. A cursor beyond the end of the mailbox, as after a restore, is
`invalid_input`, and the app downloads everything again.

Removed letters leave a tombstone (letter id only) for as long as the account exists. Triggers on `letters` and `answers` write them,
however the row disappears. An existing tombstone is never moved, because that would show what the other person did.

With 10,000 letters, export takes 0.4–1.7 s and account deletion 0.3–1.3 s, depending on what else the computer does. They are the slowest calls;
signed-in requests are cut off after 8 seconds.

## Size and speed
Measured on 2026-12-23 with made-up letters: Postgres 17.6 in Docker on a Windows 11 desktop with 32 GB, other work running, no network in between. Sizes include
indexes, page overhead and the space for large values. 1,000 letters sent through the functions took 1,640 bytes each, the same loaded in bulk 1,500; the rest is loaded in bulk.

| What | Bytes on the server |
|---|---|
| Account: our tables / sign-in records with one device | 1,200 / 2,900 |
| Each further device, until it signs out | 1,500 |
| Connection; used invitation, request (both temporary) | 370; 560, 460 |
| Note: 120 / 500 / 1,500 characters | 300 / 700 / 1,700 |
| Question: 60 / 150 / 400 characters | 250 / 340 / 580 |
| Answer: 80 / 350 / 1,500 characters | 210 / 490 / 1,700 |
| Note or answer of 1,500 Japanese characters | 4,200 |
| Private state, for each person and letter; the same as a tombstone | 310 |
| Rate counter (7 days) | 190 |
| Key of an iPhone's mailbox, one for each session at most (20,000 made at once: 115–215) | 220 |
| Each hour of use: used sign-in token (90 days) + two rows in Auth's log (30 days) | 300 + 640 |
| **Average letter with everything (3 notes to 2 questions, 4 in 5 answered): short / medium / long** | **1,000 / 1,300 / 2,500** |

| Letters in one mailbox (medium) | 1,000 | 10,000 | 50,000 |
|---|---|---|---|
| Database grows by | 1.5 MB | 12.6 MB | 61 MB |
| Everything to a new phone | 0.07 s, 5 pages | 0.8 s, 50 pages | 4.6 s, 250 pages |
| On the wire, plain / gzip | 0.8 / 0.2 MB | 8.1 / 2.0 MB | 41 / 10 MB |
| One page of 200, median | 14 ms | 15 ms | 18 ms |
| Nothing new | 68 bytes, 4 ms | 68 bytes, 6 ms | 68 bytes, 10 ms |

- A letter on the wire: 500 / 850 / 1,900 bytes for short, medium and long. The made-up words repeat, so real letters compress less than the table says.
- "Nothing new" reads five or six pages of the index `(owner_id, seq)`. `sync_account` for two people is 1.2 KB (0.5 KB gzip), 7–9 ms.
- Opening, keeping or archiving: about 2 ms and 1 KB of write-ahead log; the content is not touched. After 1,700 such changes on 1,000 letters the state table was
  24 % larger and stayed so after vacuum; on 50,000 letters 5,100 changes made 2 %. The space is used again.
- **An empty database:** 11.5 MB, and 34 MB with the other databases of the server, which Supabase counts too. A
  [new hosted project has 40–60 MB](https://supabase.com/docs/guides/platform/database-size), and the 500 MB hold for all projects of the organisation together.
- **A look of the iPhone's mailbox** (2026-12-30; 10,000 letters in the mailbox, 3,000 of them one's own notes, which stay "unopened", among 200,000 rows of others): 3 ms in the database, 3–6 ms over HTTP on this
  computer. The body is 76 bytes there and at most 27 back; headers and encryption are more than that (305 bytes of headers back). Every four hours: 6 a day, about 180 a month, nothing written.
  No index was added: with one on what is unopened a look took 2.5–2.9 ms, no real gain, for up to 30 bytes a letter and more work at each opening. A first version with `limit 2` for each kind
  read the mailboxes of everybody when nothing waited (15 ms, growing with all people); so all that waits is read first, by the owner's index.
- `node scripts/usage.mjs` shows the owner how full it is and when it will be.

**Looked for waste, found little.** Letter and answer text exists once; the only copy is the snapshot of a reported letter. Without their indexes, the queries on
letters and states read whole tables (for 50,000 letters 900–2,900 pages instead of 2–5); in the test suite only the index that finds a child's enrolment by address
went unused, because that table is tiny there. More than half of a state row's bytes are its
indexes, and sync, one's own rows and deletion each need theirs. Tombstones stay, because a phone that was away for long needs them. The one thing that grew without
end were used sign-in tokens: 5 an active day make 0.5 MB a year and person, about 400 letters. Kept for 90 days they level off at about 135 KB, and Auth's log at
about 100 KB, for each person who uses the app in five different hours a day.
The mailbox on an Android home screen adds about six renewed sessions a day ([OPERATING_COSTS.md](OPERATING_COSTS.md#the-mailbox-on-the-home-screen)). Auth can be told not to write it to the database; decide that when space gets short.

## Retention
`purge_expired()` must run daily. The pilot does it by itself; on a hosted project nothing schedules it yet: enable `pg_cron` and run once:
`select cron.schedule('purge', '17 3 * * *', 'select public.purge_expired()');`

| Data | Removed |
|---|---|
| Letter | When both deleted it, or its writer's account is deleted |
| Requests | At expiry (30 days) |
| Invitations | 30 days after expiry |
| Ended connections without letters | 30 days |
| Rate counters | 7 days |
| Sign-up without a profile | 24 hours after the last sign-in |
| Enrolment nobody used, undecided consent | 30 days; enrolling the address again does not extend it |
| Child account without valid consent | 30 days, but not while an appeal is open |
| Child account without any use | 12 months since last sign-in or session refresh |
| Consent record | 3 years after it ended |
| Closed reports, decided appeals | 180 days; appeals also with the account |
| Id and address of someone reported for `child_safety` | With the report |
| Hashed address of a suspended person | 2 years after the suspension or the deletion, or when the suspension is lifted |
| Hashed address of a child account, or of one lowered to teen, that was left, purged or moved to another address | 12 months from that day, or as described under Access |
| Id of an ended account, with the date | 35 days, longer than any backup is kept |
| Pairing code | When the child joins, after five wrong tries, or with the enrolment |
| Auth's own log | 30 days, or with the account |
| Used sign-in (refresh) tokens | 90 days, but never the one before the current: a phone that missed a reply comes back with it. A used token that comes back ends its session, which is how a copied one is noticed. **What is left:** when a phone was away for longer than 90 days and somebody else went on with its copied token, the phone has to sign in again and the other one stays signed in, until the person ends the other sessions |
| Unfinished sign-ins of the auth service (`flow_state`) | 24 hours |
| Hashed recovery codes, the working and the waiting one, with the day they were made | When used, replaced or removed, or with the account; the time of the last recovery stays with the account |
| Hashed key of an iPhone's mailbox | With its session, or when a new one replaces it. No clean-up of its own |
| Hashed address of an invited person | When the account is made, or when the owner withdraws it |
| Audit | 2 years |
| Notice (warning) | When the person dismisses it |

A legal hold keeps the report, its snapshot, its audit rows, and the ids and addresses of both people (`held_…` columns). It cannot be lifted within a year.

## Alerts
A `child_safety`, `threat` or `self_harm` report adds a row (id, reason, time) to `private.report_alerts`. Point the `report-alert` webhook at inserts into
**that table, not `reports`**: a webhook sends the whole row, and a report row contains the letter.

## Appeals and age signals
An appeal is against a suspension or against an account locked by a store age signal (`appeals.kind`), one open at a time for each.
The second kind is only for accounts no guardian ever enrolled (`profiles.had_guardian`). The first signal that lowers an account keeps
the band it had. Deciding with `p_uphold = false` restores it and sets `ignores_age_signal`. Lookup stays off, and connections that
ended stay ended. If the person accepted a guardian in the meantime, the appeal can only be upheld.

## Content filter
`private.blocked_phrases` holds a short list of severe threats and commands. Text is folded first (case, accents, full-width letters,
digit swaps, punctuation). It is English only, easy to get around, and **no replacement for reports and human moderation**.
Add phrases in a migration, already folded; a constraint checks that.

## Changing the schema
1. `supabase migration new <topic>`. **The migrations are append-only from the private pilot on:** its database holds real letters and refuses to
   start when a file it has applied was changed. Never edit an existing one, only add.
2. New table: enable row-level security and revoke everything, as at the end of `…0200`. New function: `set search_path = ''` and an
   explicit grant. `tests/db/access.test.mjs` fails otherwise.
3. New catalogue item: `alter type private.… add value` in its own migration, and the same id in `src/domain/catalog.ts`.
4. `supabase db reset`, then `npm run test:db`.

**Rolling back.** There are no down migrations. Write a new migration that reverses the change; for damaged data restore a backup. Take one before any migration that deletes or rewrites rows.

`seed.sql` switches the environment to `development`, which makes test consent count. Never run it, or `db push --include-seed`,
against a hosted project. It refuses when any account outside `@example.com` exists, but an empty hosted project would not stop it.
Migrations alone give `production`.

## Tests
`npm run test:db` needs the running local stack. Files create their own people and can run together. They refuse any
host but this machine. `auth.test.mjs`, `security.test.mjs` and part of `recovery.test.mjs` go through the auth service over HTTP with real emailed codes; the rest set
the API's roles and claims in SQL.
