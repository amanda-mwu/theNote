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

Main tables: `profiles`, `connections` (one row per pair, replaced when they reconnect), `requests`, `retired_note_ids`, `letters` and `answers` (content), `mailbox` (one row
per person per letter: private state or tombstone), `mailbox_counters`, `consents`, `enrollments`, `reports`,
`appeals`, `refused_addresses`, `age_locked_addresses`, `deletions`, `notices`, `audit`.
`settings` is one row: environment, terms version, hashing key, consent provider, oldest app version that still works.

## Access
- Row-level security is on everywhere. `anon` and `service_role` have no table rights; `authenticated` can only read, only its own rows,
  and only in the tables that `sync_*` needs. A sender has no route to the recipient's `mailbox` row.
- Every function has an empty `search_path`. Execute is revoked from `public` by default, also for future functions; each migration
  grants its own.
- `require_caller` runs first in every function: live `auth.sessions` row, profile, not suspended, consent for a child.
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
| `no_password` | Blanks the password on every insert and update. The review account keeps the one an administrator set in SQL, whatever the auth service is asked. Blanks phone numbers for everyone |
| `no_user_metadata`, `no_identity_metadata` (on `auth.identities`) | Keep only `age_band` and the two `…_verified` flags of what the client sent; the identity also its own id and address |
| `no_phone` (on `auth.identities`) | Refuses the copy of a phone number there, which undoes the whole request |
| `keep_refused` | Keeps the hashed address of a suspended person who is deleted, so that it cannot get a profile again |
| `follow_address` | Updates the address kept with a `child_safety` report when that person changes theirs; locks the earlier address of an account under the age lock |
| `forget_users` | Notes the id in `private.deletions`; removes the person's rows from `auth.audit_log_entries` |

`postgres` may create triggers on `auth.users` (and `auth.identities`) but not drop or disable them, so a later migration changes the function instead.
After restoring into another project, check that all seven exist: they belong to the `auth` schema, which dumps usually leave out.

**Review account** (app store reviewers cannot read a mailbox). Sign up with a code and create the profile in the app, then run in the
SQL editor, with a long random password:

```sql
update auth.users set raw_app_meta_data = raw_app_meta_data || '{"review": true}',
  encrypted_password = extensions.crypt('<password>', extensions.gen_salt('bf')) where email = '<address>';
```
Its password then signs in, and for 10 minutes counts as a fresh code. Only the same statement changes it. End it by removing the flag, which also clears the password:
`update auth.users set raw_app_meta_data = raw_app_meta_data - 'review' where email = '<address>';`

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
- The daily clean-up skips whoever is busy when it notes a lost consent, and sign-ups that are being finished.
- The rate limit (advisory, per person and action) belongs to one person only. It is counted after 3; `send_letter` and `send_answer` take it before 3.

## Sync
Each mailbox has a counter. Every change to a mailbox row takes the next position, and the counter row stays locked until commit, so
positions become visible in order. A reader pages by `(owner_id, seq)`; the cursor is the last position seen. Nothing can appear
behind it, and a long transaction elsewhere does not delay anyone. A cursor beyond the end of the mailbox, as after a restore, is
`invalid_input`, and the app downloads everything again.

Removed letters leave a tombstone (letter id only) for as long as the account exists. Triggers on `letters` and `answers` write them,
however the row disappears. An existing tombstone is never moved, because that would show what the other person did.

Measured locally with 10,000 letters: 50 pages of 200 in about 0.6–1.2 s (median 12–25 ms), export 0.4–0.7 s, account deletion
0.3–0.6 s. Export and deletion are the slowest calls; signed-in requests are cut off after 8 seconds.

## Retention
`purge_expired()` must run daily; nothing schedules it yet. On the hosted project, enable `pg_cron` and run once:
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
host but this machine. `auth.test.mjs` and `security.test.mjs` go through the auth service over HTTP with real emailed codes; the rest set
the API's roles and claims in SQL.
