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
| `…0200_helpers_and_rls` | Caller check, ages, text, locks, rate limits, tombstone triggers, policies |
| `…0300_account` | Status, profile, preferences, sessions, `sync_account` |
| `…0400_people` | Requests, invitations, connections, blocks, reports, appeals |
| `…0500_letters_and_sync` | Sending, answering, private state, `sync_letters` |
| `…0600_family` | Consent, enrolment, guardian controls, store age signal, sign-up hook |
| `…0700_moderation_retention_deletion` | Export, deletion, moderation, `purge_expired` |

Main tables: `profiles`, `connections` (one row per pair, reused), `requests`, `letters` and `answers` (content), `mailbox` (one row
per person per letter: private state or tombstone), `mailbox_counters`, `consents`, `enrollments`, `reports`,
`appeals`, `notices`, `audit`.
`settings` is one row: environment, terms version, hashing key, consent provider.

## Access
- Row-level security is on everywhere. `anon` and `service_role` have no table rights; `authenticated` can only read, only its own rows,
  and only in the tables that `sync_*` needs. A sender has no route to the recipient's `mailbox` row.
- Every function has an empty `search_path`. Execute is revoked from `public` by default, also for future functions; each migration
  grants its own.
- `require_caller` runs first in every function: live `auth.sessions` row, profile, not suspended, consent for a child.
- What must stay hidden is decided in `private.people_view`: a request without a real target has `to_id` null, and a declined or
  blocked one keeps showing as pending.
- `redeem_invitation` returns its failure with HTTP status 400 instead of raising it, so that the attempt stays counted.
  `supabase-js` shows an ordinary error. **Direct SQL callers get the error object as a value.**

## Locks
Always in this order: rate limit (advisory, per person and action) → people (`profiles` rows by id, `private.lock_people`) → request,
invitation, letter or report → mailbox counters by owner. After waiting, functions read again before they decide.
Whatever changes several people (deletion, consent, suspension) uses `private.lock_with_related`.

## Sync
Each mailbox has a counter. Every change to a mailbox row takes the next position, and the counter row stays locked until commit, so
positions become visible in order. A reader pages by `(owner_id, seq)`; the cursor is the last position seen. Nothing can appear
behind it, and a long transaction elsewhere does not delay anyone.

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
| Enrolment nobody used, undecided consent | 30 days |
| Child account without valid consent | 30 days, but not while an appeal is open |
| Child account without any use | 12 months since last sign-in or session refresh |
| Consent record | 3 years after it ended |
| Closed reports, decided appeals | 180 days |
| Audit | 2 years |
| Notice (warning) | When the person dismisses it |

A legal hold keeps the report, its snapshot, its audit rows and the ids of both people. It cannot be lifted within a year.

## Alerts
A `child_safety` report adds a row (id, reason, time) to `private.report_alerts`. Point the `report-alert` webhook at inserts into
**that table, not `reports`**: a webhook sends the whole row, and a report row contains the letter.

## Appeals and age signals
An appeal is against a suspension or against an account locked by a store age signal (`appeals.kind`), one open at a time for each.
The second kind is only for accounts no guardian ever enrolled (`profiles.had_guardian`). The first signal that lowers an account keeps
the band it had. Deciding with `p_uphold = false` restores it and sets `ignores_age_signal`. Lookup stays off, and connections that
ended stay ended. If a guardian enrolled the account in the meantime, the appeal can only be upheld.

## Content filter
`private.blocked_phrases` holds a short list of severe threats and commands. Text is folded first (case, accents, full-width letters,
digit swaps, punctuation). It is English only, easy to get around, and **no replacement for reports and human moderation**.
Add phrases in a migration, already folded; a constraint checks that.

## Changing the schema
1. `supabase migration new <topic>`. Never edit a migration that has reached the hosted project.
2. New table: enable row-level security and revoke everything, as at the end of `…0200`. New function: `set search_path = ''` and an
   explicit grant. `tests/db/access.test.mjs` fails otherwise.
3. New catalogue item: `alter type private.… add value` in its own migration, and the same id in `src/domain/catalog.ts`.
4. `supabase db reset`, then `npm run test:db`.

**Rolling back.** There are no down migrations. Before release, fix the file and reset. After release, write a new migration that
reverses the change; for damaged data restore a backup. Take one before any migration that deletes or rewrites rows.

`seed.sql` switches the environment to `development`, which makes test consent count. Never run it, or `db push --include-seed`,
against a hosted project. Migrations alone give `production`.

## Tests
`npm run test:db` needs the running local stack. Files create their own people and can run together. They refuse any
host but this machine. `auth.test.mjs` signs up over HTTP with real emailed codes; the rest set the API's roles and claims in SQL.
