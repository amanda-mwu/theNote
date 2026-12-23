# Security

**No outside professional has reviewed or penetration-tested this app.** This was an internal review by someone other than the author of
the code, on 2026-12-23, against the local stack only (Auth 2.195.0, PostgREST 16.1, Postgres 17). The hosted project was not tested. Checks on a
virtual Android phone came later and are in [QA_RESULTS.md](QA_RESULTS.md). "Tested" below means an attack was run; "read" means the code was only read.
`tests/db/security.test.mjs` holds the tests for the findings that a test can show. A failing test there is an open finding.
The reviewer attacked the fixes again the same day; numbers 12 to 18 are what that round found. A second pass on 8, 9 and 12 to 18, also on
2026-12-23, found 12, 14, 15, 17 and 18 closed, opened 13 again, found 19, and left smaller gaps in 8, 12 and 16. The database engineer fixed
those and tested them with the reviewer's scenarios. The reviewer attacked those once more
the same day and found 13, 19 and 20 and the gaps in 8 and 16 closed.

A fifth pass on the same day, by a reviewer who had seen none of the earlier rounds, covered the whole system at commit `391ced4`. It found 21 to 27.
Those are recommendations until their row says otherwise.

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
| Export and deletion need a code from the last 10 minutes. Refreshing the token does not renew that time; a password counts only for the review account | Tested |
| No way of setting a password works: sign-up, session, password reset, fresh code. Nobody can give themselves the review flag | Tested |
| An address change needs the codes from both mailboxes | Tested |
| A phone number sent through Auth is stored in none of its tables | Tested |
| Test consent is refused, and earlier test consent stops counting, in `production` | Tested |
| `age_band` in user metadata only opens the sign-up hook; changing it later does not change the band | Tested |
| A wrong invitation code stays counted, also with request headers meant to undo it | Tested |
| Sending while being blocked, and accepting after declining, are refused | Tested |
| Webhook: HMAC over the raw body, constant-time check, 5 minutes, a repeated message changes nothing | Read |
| Phone database: SQLCipher or no start; key for this device only; key deleted before the file | Read; encrypted file and complete wipe tested on a virtual phone |
| Browser stand-ins are not in the Android and iOS bundles and throw outside a browser | Bundles tested, throw read |
| An invitation link never sends anything by itself; the app reads no session from links | Read |

## Secrets
- The app contains only public values. `app.config.ts` refuses a production build with a key that is not publishable or a local address.
- Service key: moderation computer and edge functions only. It reaches all Auth users, so treat it like the database itself.
- `CONSENT_WEBHOOK_SECRET`, `ALERT_TOKEN`: function secrets, never in the repository. Rotate after anyone with access leaves.
- CI needs no secrets, runs with read-only rights and scans the history with gitleaks.

## Findings

| # | Severity | Finding | Status |
|---|---|---|---|
| 1 | Critical | Auth accepts passwords. Whoever registers an address with a password first can sign in once its owner has joined | Closed: a trigger on `auth.users` blanks every password, except for the review account |
| 2 | High | A stolen session can set a password and return after being revoked | Closed: same trigger |
| 3 | High once age 12 opens | Enrolling the address of an account locked by an age signal, or left by its guardian, makes a stranger its guardian without asking: export and deletion included. For a new child, the first of two guardians wins | Closed: nothing is linked without agreement, see also 12 and 13 |
| 4 | Medium | The password-reset mail contains a sign-in link to `thenote://`, which another app can claim | Closed locally: code-only templates for every mail, no redirects. The hosted project needs them pasted in |
| 5 | Medium | Someone blocked or removed can write through their display name, and sees later names and pictures | Closed: both are frozen when a connection ends or a block is made |
| 6 | Medium | Auth's audit log keeps the address after account deletion, without a period | Closed: removed with the account and after 30 days |
| 7 | Medium | Auth's own endpoints tell whether an address has an account, and whether a child's address is enrolled | **Open.** CAPTCHA and hosted rate limits make it slow; full cure needs our own endpoint in front |
| 8 | Medium | A suspended person can delete the account and join again. A legal hold keeps an id that no longer leads to anyone | Closed for the same address: hash kept 2 years, address kept in a held report. A `child_safety` report also keeps id and address, so suspending works after the person left, and reaches a new account under that address; it follows a change of address, and a report filed while the account is being deleted is refused cleanly. For other reasons, someone who leaves before a moderator acts is still not known. Another address, or an alias of the same mailbox, works |
| 9 | Low | After 30 days an ended connection shows whether the other person kept the letters | Closed: `not_found` as soon as the caller has no letters left; see also 17 |
| 10 | Low | An open appeal of a deleted account is never removed | Closed: deleted with the account |
| 11 | Low | Text with a NUL or broken emoji half ends up in the database log (short excerpt) | Closed in the app, which removes both. The database cannot: it refuses such a request before our code runs, and still logs an excerpt when someone calls the API directly |
| 12 | High once age 12 opens | A child whose guardian withdrew consent can accept any other adult. The parent then loses sight, export and deletion; the new adult can export everything the child wrote before | Closed: only the first guardian's offers count until they use `child_release`, delete the account, or the 30 days end. A guardian who was suspended or turned out to be a minor can still use `child_release` |
| 13 | High once age 12 opens | Guardians are told apart only by a display name they choose. A stranger can take the parent's name, and the two offers look the same | Reopened: with a similar address, the hint (`mi•••@example.com`) looked the same too. Closed again: the child also needs six digits that the guardian tells them in person. Five wrong tries use the code up. It does not help when the child is told the stranger's code |
| 14 | Medium | A teen hears that a code belongs to an adult only after the request is live. If the adult accepts first, cancelling fails and the two stay connected | Closed: nothing is created until the minor confirms; the code stays usable |
| 15 | Medium | Sign-up answers 403 for the address of a suspended person who left, and 200 for others. Anyone can test an address for it | Closed: checked in `create_profile`, after the code |
| 16 | Low | A contact who is still shown as connected but refuses letters with `not_connected` can only be suspended | Closed: every reply is the same as for an ended connection, for guardians too, and when an accepted request is accepted again |
| 17 | Low | After purge, connecting again brings back the old connection id and nickname only if the other person had kept letters | Closed: always a new id and no preferences |
| 18 | Low | A signed-in person can store any phone number on the account through Auth, unchecked. It opens nothing while phone sign-in is off | Closed: blanked on the user, and the copy in `auth.identities` is refused, which undoes the request |
| 19 | High | A child whose guardian withdrew consent, or an account locked by an age signal, deletes itself and signs up again as a teen with the same address | Closed for the same address: hash kept 12 months, only joining with a guardian works. Another address still works. So does leaving after a signal that lowered an adult to teen |
| 20 | High | A sender can tell a block from a removal: a request by Note ID that never arrived stayed in their list after they blocked that person or connected again, a delivered one went. The same gap showed a changed Note ID, a hidden or suspended person, and showed a child's guardian that a request was declined or blocked | Closed: every request keeps its real target in the database and is settled by it; old Note IDs keep their owner. `tests/db/promise.test.mjs` compares nine reasons with seven later actions |
| 21 | High before hosting | An emailed code has six digits. The sign-in service limits wrong tries per network address, not per account, and a wrong try does not use the code up. That is thin protection against a determined attack on one person | **Open.** Use eight digits. Tested locally: the code survives many wrong tries. The effect under hosted limits is calculated, not tested |
| 22 | Medium once age 12 opens | A guardian who is suspended, or found to be a minor, in the same moment as they enrol a child keeps that enrolment, and the child can join | **Open.** Tested. The enrolment has to check the guardian again after waiting |
| 23 | Low | A request from someone who is suspended stays in the other person's list. Saying yes shows nothing, but the two are connected once the suspension is lifted | **Open.** Tested |
| 24 | Low | A name can be invisible, or hold invisible characters that make it look like another name | **Open.** Tested |
| 25 | Low | Signed-in people can store free data with their own sign-in record. Nobody else sees it, but it is not in the export | **Open.** Tested |
| 26 | Low | Lowering the age through the store signal needs no fresh code. Someone with an unlocked phone can lock the account, which is then deleted after 30 days unless its owner appeals | Accepted, see below. Tested |
| 27 | Low, hosted only | Hosted projects switch on services the app does not use (two-step enrolment, realtime, file storage) | **Open.** Switch them off, see "Before release". Not tested |

## Decided
- An address a guardian enrolled cannot join as a teen or adult. So any guardian can hold up an address for 30 days. Enrolling it again does not extend
  that; removing the enrolment and starting over with a new consent does. It also stops a child who turned 13 before joining. Support resolves it.
- An address of a child who left stays locked for 12 months, also when the child turns 13 in that time. Support can remove the row in `private.age_locked_addresses`.
- A minor who uses an adult's code is told so and has to confirm before the adult hears of it.
- Nothing can be sent to a suspended person; the writer sees an ended connection, without the reason.

## Known and accepted for now
Reviewed one by one on 2026-12-23, together with the "Accepted" list in [KNOWN_LIMITATIONS.md](KNOWN_LIMITATIONS.md). None is critical.
"Now" means it can be solved in this repository, without an outside account or decision.

| Limitation | Severity | Why accepted | Now? | Effect in production | Recommendation |
|---|---|---|---|---|---|
| No outside review or penetration test | High (assurance) | Costs money | No | Unknown weaknesses may remain | Before a public release; not needed for a private pilot |
| Not end-to-end encrypted | Medium | Moderation, recovery and new phones need readable letters | No | The operator, or whoever takes over the server or its key, can read letters | Keep saying so. Few people with access, two-step sign-in for them |
| An address can be tested for an account (finding 7) | Medium | The sign-in service answers differently | Partly | Someone who knows an address can learn that it has an account | CAPTCHA and hosted limits at launch; our own endpoint in front later |
| A suspended person returns with another address | Medium | Without identity checks there is no cure | No | Moderation has to act again. They must be accepted by people again | Accept. Blocks and reports are the answer |
| An adult lowered to teen by the store can leave and join again as an adult | Medium | The lock covers child accounts only | Yes | A teen can get adult features until the next signal | Keep the address hash for this case too, before a US release |
| Lowering the age needs no fresh code (26) | Low | A code would let a child refuse the signal | No | An unlocked phone can cost someone the account; an appeal stops the deletion | Accept. Send an email when an account is locked, once there is a sender |
| Removing a letter or warning someone can hint at a report | Low | An action that works can be noticed | No | The writer may guess who reported | Accept; `MODERATION.md` tells moderators to weigh it |
| An adult can conclude that someone is 12 from an accepted request without a connection | Low | The guardian has to agree first | Yes | Only once age 12 opens | Before that: tell every sender that a connection can take a while |
| The age lock knows the last address only | Low | Earlier addresses are not kept | Yes | A child can return with an earlier address | Before age 12 opens: also lock the address the guardian enrolled |
| A child who left stays locked for 12 months, also past 13 | Low | Otherwise leaving would lift the lock | Yes | A few support requests | Keep the date of the 13th birthday with the hash and end the lock then |
| A guardian can hold up an address by enrolling it again | Low | Guardians must be able to start over | Yes | A nuisance for one address; needs a paid or checked consent each time | Accept. Support removes it |
| A child can stay locked after 13 while the store reports an old age | Low | The store's word can only lower | No | An appeal is needed | Accept |
| An account can move to a locked or refused address | Low | It already existed, so it gains nothing | Yes | None known | Accept |
| A guardian sees name and age group of someone their child asked, and that the request ends when that account is deleted | Low | The guardian decides about that person | No | Shows no other action of that person | Accept |
| A legal hold keeps the address from the day it began | Low | Evidence should not change | Yes | A later address is missing from the hold | Accept. A child-safety report follows the change by itself |
| Whoever knows the review password can change it | Low | A made-up account without real letters | Yes | Store reviewers are locked out until it is set again | Let the trigger keep the password unless an administrator changes it |
| `seed.sql` does not refuse a new, empty hosted project | Low | It never runs by itself | Partly | Test consent would count, so age 12 would be open | Check `environment = 'production'` after every deployment |
| Drafts are lost when another device ends the session | Low | A lost phone must be wiped | No | Lost drafts, no exposure | Accept; the app warns first |
| The word filter knows English only | Low | A small net, not moderation | Yes | Abuse in other languages is found by reports only | Add phrases with each new language |
| The browser preview is not encrypted | Low | For development only | – | None: production builds leave it out | Accept |

Two entries of that list, no push notifications and English only, are not about security.

**Libraries.** `npm audit --omit=dev` lists 36 entries (15 high, none critical) from five packages. `plist`, `glob` and `minimatch` belong to build and
test tools and read only our own files. `css-what` and `domutils` come with `react-native-svg` for style sheets inside SVG files, which the app
does not use. Nobody outside can reach any of them. The offered fix goes back to old major versions; wait for new ones instead.

## Before release
- [x] Findings 1, 2, 4, 5 and 6 closed (local stack)
- [x] Findings 8 and 12 to 20 closed (local stack)
- [x] The reviewer has checked the second round (8, 9, 12 to 18)
- [x] The reviewer has checked the third round (13, 19, 20, and the changes to 8, 12 and 16)
- [ ] Hosted project: the five triggers listed in `DATABASE.md` exist, and a password sign-up for a test address cannot sign in
- [ ] Hosted project: code-only text in every mail template, no wildcard redirect
- [ ] Hosted project: hook on, hosted rate limits kept (never push `config.toml`: its limits are for tests), CAPTCHA, `environment = 'production'`
- [ ] Findings 21 to 25 closed. 21 before anybody uses a hosted project, 22 before age 12 opens
- [ ] Hosted project: codes of eight digits; two-step enrolment, realtime and file storage off; only the schema `public` in the data API
- [ ] `consent-webhook` deployed with `--no-verify-jwt`, like `report-alert`; otherwise the provider's calls are refused
- [ ] `purge_expired()` scheduled and checked; nothing runs it today, so no retention period holds yet
- [x] On a virtual Android phone: database file unreadable, wipe on sign-out, account switch ([QA_RESULTS.md](QA_RESULTS.md))
- [ ] The picture in the app switcher: not checked. Nothing in the code hides an open letter there
- [ ] The same checks on an iPhone
- [ ] Store age signals with real accounts. On iOS the code takes an upper bound of 13 as "under 13"; confirm what Apple really sends
- [ ] Review account made as in `DATABASE.md`; its password is only in the store consoles. Remove the flag when it is not needed
