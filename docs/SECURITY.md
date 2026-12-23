# Security

Reviewed 2026-12-23 against the local stack only (Auth 2.195.0, PostgREST 16.1, Postgres 17). The hosted project, a phone and the
screens were not tested. "Tested" below means an attack was run; "read" means the code was only read.
`tests/db/security.test.mjs` holds one test for each finding that a test can show. **A failing test there is an open finding.**

## What we protect, from whom

| Asset | Threat |
|---|---|
| Letters, drafts, answers | Another user, a stolen session, a lost phone, a deleted account that is not really gone |
| What a recipient did | The sender, through replies, counters, errors or side effects |
| Minors | Adults who hide their age, false guardians, a child who skips the guardian |
| Who has an account | Anyone with an address list |
| Moderation | A suspended person who returns, evidence that disappears |
| Service key, webhook secrets | Leaks into the app, the repository or logs |

Actors: nobody signed in (holds the public key), a signed-in adult or teen, a child, a guardian, someone with a stolen session or an
unlocked phone, a store reviewer, a moderator, the operator. The app itself is not trusted: everyone can call the API directly.

## Protections

| Protection | Evidence |
|---|---|
| Only the functions of the contract are reachable; `anon` can run none; `service_role` only its eight | Tested |
| 21 functions called with ids of other people: each refused, none acted | Tested |
| Every function has an empty `search_path`; row-level security is on for every table | Tested |
| A revoked session stops at once: API, Auth and refresh | Tested |
| Export and deletion need a code from the last 10 minutes. Refreshing the token does not renew that time; a password does not count | Tested |
| Test consent is refused, and earlier test consent stops counting, in `production` | Tested |
| `age_band` in user metadata only opens the sign-up hook; changing it later does not change the band | Tested |
| A wrong invitation code stays counted, also with request headers meant to undo it | Tested |
| Sending while being blocked, and accepting after declining, are refused | Tested |
| Webhook: HMAC over the raw body, constant-time check, 5 minutes, a repeated message changes nothing | Read |
| Phone database: SQLCipher or no start; key for this device only; key deleted before the file | Read |
| Browser stand-ins are not in the Android and iOS bundles and throw outside a browser | Bundles tested, throw read |
| An invitation link never sends anything by itself; the app reads no session from links | Read |

## Secrets
- The app contains only public values. `app.config.ts` refuses a production build with a key that is not publishable or a local address.
- Service key: moderation computer and edge functions only. It reaches all Auth users, so treat it like the database itself.
- `CONSENT_WEBHOOK_SECRET`, `ALERT_TOKEN`: function secrets, never in the repository. Rotate after anyone with access leaves.
- CI needs no secrets, runs with read-only rights and scans the history with gitleaks.

## Open findings

| # | Severity | Finding | Fix |
|---|---|---|---|
| 1 | Critical | Auth accepts passwords. Whoever registers an address with a password first can sign in once its owner has joined | Trigger on `auth.users` that blanks `encrypted_password`, except for the review account |
| 2 | High | A stolen session can set a password and return after being revoked | Same trigger |
| 3 | High once age 12 opens | Enrolling the address of an account locked by an age signal, or left by its guardian, makes a stranger its guardian without asking: export and deletion included. For a new child, the first of two guardians wins | Show the guardian's name; link only after the account holder agrees |
| 4 | Medium | The password-reset mail contains a sign-in link to `thenote://`, which another app can claim | Code-only templates for every mail; no wildcard redirect |
| 5 | Medium | Someone blocked or removed can write through their display name, and sees later names and pictures | Keep name and picture as they were when the connection ended |
| 6 | Medium | Auth's audit log keeps the address after account deletion, without a period | Delete the entries with the account and by age in `purge_expired`, or switch the table off |
| 7 | Medium | Auth's own endpoints tell whether an address has an account, and whether a child's address is enrolled | CAPTCHA and hosted rate limits; full cure needs our own endpoint in front |
| 8 | Medium | A suspended person can delete the account and join again. A legal hold keeps an id that no longer leads to anyone | Decision: keep a keyed hash of the address; copy the address into a held report |
| 9 | Low | After 30 days an ended connection shows whether the other person kept the letters | Treat a connection the caller cannot see as `not_found` |
| 10 | Low | An open appeal of a deleted account is never removed | Delete it with the account |
| 11 | Low | Text with a NUL or broken emoji half ends up in the database log (short excerpt) | Remove both in `cleanText` before sending |

## Decisions needed
- An address a guardian enrolled can join as an adult by giving another birth month. Refusing it lets any guardian block an address for 30 days.
- A teen who uses an adult's code is never told that the person is an adult; only the opposite direction shows it.
- An adult who accepts a 12-year-old's request sees "accepted" but no connection, and can conclude the age.
- Letters to a suspended person still arrive and are in their export. Hiding the suspension from senders is why.

## Before release
- [ ] Findings 1 to 6 closed, and `tests/db/security.test.mjs` green without `todo`
- [ ] Hosted project: hook on, hosted rate limits kept (never push `config.toml`: its limits are for tests), CAPTCHA, `environment = 'production'`
- [ ] `consent-webhook` deployed with `--no-verify-jwt`, like `report-alert`; otherwise the provider's calls are refused
- [ ] `purge_expired()` scheduled and checked; nothing runs it today, so no retention period holds yet
- [ ] On a phone: the database file is unreadable without its key, wipe on sign-out, account switch, screenshot of the app switcher
- [ ] Upper age bound on iOS: check whether "under 13" arrives as 12 or 13. With 13 the account would count as a teen
- [ ] Store reviewers sign in with a password and so cannot export or delete the account. Give them another way
