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

A sixth pass, also on 2026-12-23, attacked the fixes for 21 to 27, the pilot server and the backup scripts on a pilot server of its own. It found 28 to 33.
Another device in the Wi-Fi was not used: the server was called through its network address from the same computer.

The same reviewer checked the fixes for 28, 29, 31 and 32 at commit `a97e699`. All four are closed.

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
| Only the functions of the contract are reachable; `anon` can run exactly one, `mailbox_look`; `service_role` only its eight | Tested before `mailbox_look` was added; with it: the database tests check the rights again and passed, and the pilot server refuses to start with any other open function |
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
| The record for the mailbox on the home screen lies outside the encrypted database: fixed words only, no number, name, text, id or key, in no backup, deleted first when somebody signs out | App tests; on a virtual Android phone the record was gone after signing out |
| The iPhone's widget never gets the session. Its key opens only `mailbox_look`, which answers with one of eleven fixed words or `null`, writes nothing, and gives the same `null` whatever the reason | Database tests, and an attack by the reviewer; on the simulated iPhone a look brought its key and nothing else |
| That key is stored on the server only as a hash, one for each session, and ends with it. On the phone it lies in the Keychain, for this device only, shared by app and widget alone | Server: database tests, also with the key read back from a backup. Phone: read; that the widget can read the key was seen in the simulator, the Keychain of a real iPhone was not tried |
| After signing out, for another person, a session that ended or a suspension: closed mailbox, late answers dropped. Signing out removes the key from the phone at once; on the server it is useless once the session has ended there | Signing out and an ended session: seen on the simulated iPhone. Another person, a suspension and late answers: tests |
| The widget speaks HTTPS only (http only in a test build with a local server), follows no redirect and stores no reply or cookie | Tests against a small local server, and the build for people is refused with http; storage read in the code |
| `thenote://mailbox` can be opened by any app: it only turns to a page, opens no letter and closes no page with unsaved words. On Android no other app can speak to the widget or change where its taps lead | App tests; the second part read |

## Secrets
- The app contains only public values. `app.config.ts` refuses a production build with a key that is not publishable or a local address.
- Service key: moderation computer and edge functions only. It reaches all Auth users, so treat it like the database itself.
- `CONSENT_WEBHOOK_SECRET`, `ALERT_TOKEN`: function secrets, never in the repository. Rotate after anyone with access leaves.
- CI needs no secrets of ours and runs with read-only rights. Two jobs may do more: publishing the cleaned report of a phone run (`contents: write`) and queueing an iPhone run
  again (`actions: write`).
- `repository-scan.yml` looks for secrets in the whole history with every push and pull request. One finding is known and no secret: a public commit number of the sign-in service. The exception in the workflow names its commit, file, rule and line, so the same value anywhere else is reported again; files of the repository can't add one. The scanner is fixed by its digest and runs without a network; the scan fails when no history
  was read, and nothing in the repository can switch it off (comment, attributes, ignore file). It guards against accidents, not against a determined author, and it runs after the push:
  a key that was pushed must be replaced.
- Accepted while the repository is public: a pull request from a copy can cancel a phone run. What was public stays public in copies.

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
| 19 | High | A child whose guardian withdrew consent, or an account locked by an age signal, deletes itself and signs up again as a teen with the same address | Closed for the same address: hash kept 12 months, only joining with a guardian works. Later also for an adult lowered to teen, and for addresses the account had while it was locked. Another address still works |
| 20 | High | A sender can tell a block from a removal: a request by Note ID that never arrived stayed in their list after they blocked that person or connected again, a delivered one went. The same gap showed a changed Note ID, a hidden or suspended person, and showed a child's guardian that a request was declined or blocked | Closed: every request keeps its real target in the database and is settled by it; old Note IDs keep their owner. `tests/db/promise.test.mjs` compares nine reasons with seven later actions |
| 21 | High before hosting | An emailed code had six digits. The sign-in service limits wrong tries per network address, not per account, and a wrong try does not use the code up | Closed locally: eight digits, in the local settings and the pilot. The code still survives wrong tries (88 tested). The hosted project needs the setting |
| 22 | Medium once age 12 opens | A guardian who is suspended, or found to be a minor, in the same moment as they enrol a child keeps that enrolment, and the child can join | Closed: the guardian is checked again after waiting. Tested with both |
| 23 | Low | A request from someone who is suspended stays in the other person's list. Saying yes shows nothing, but the two are connected once the suspension is lifted | Closed: hidden and refused while the suspension lasts. Lifting it at the same moment as accepting, blocking, declining, deleting or a guardian's decision was tested, 8 to 12 times each: no deadlock, nobody connected without a yes |
| 24 | Low | A name can be invisible, or hold invisible characters that make it look like another name | Mostly closed: invisible characters are refused. What is left is 33 |
| 25 | Low | Signed-in people can store free data with their own sign-in record | Closed: only the age group and two yes/no values stay. Sign-up, refresh, sign-in and change of address still work. Tested |
| 26 | Low | Lowering the age through the store signal needs no fresh code. Someone with an unlocked phone can lock the account, which is then deleted after 30 days unless its owner appeals | Accepted, see below. Tested |
| 27 | Low, hosted only | Hosted projects switch on services the app does not use (two-step enrolment, realtime, file storage) | **Open.** Switch them off, see "Before release". Not tested. The pilot does not have them |
| 28 | Medium | Building the Android app copies the whole project folder into the Docker volume `the-note-android-work`: also `backups/` (letters, addresses, hashing key) and `.pilot/` (database password, signing secret). `erase` does not remove them, and the build's downloaded packages can read them while they have internet access | Closed: the build sees empty folders in their place, and an empty file for every `.env` in the main folder. Tested with the shipped mounts, and without them as a control. The copies are gone from the volume |
| 29 | Low | The pilot keeps its newest 14 backups however old they are. The privacy policy says deleted data leaves the backups after 7 days | Closed: backups of the running server older than 7 days go once the new one is checked. Tested: a failed backup removes nothing, another server's stay. See below for when this does not run |
| 30 | Low | Behind Docker every device looks like the same address to the pilot, so all share one limit of two sign-in calls a second. The sign-in service sets no limit of its own there. One device can lock everyone out of signing in | Accepted for the pilot, see below. It can't make the start script or the status stop the server: they say "busy". Tested with a flood. The shared address was seen; a second device is inferred |
| 31 | Low | The test app is signed with the "Android Debug" certificate, whose key is probably the public one of the template, and is downloaded without encryption. Someone in the Wi-Fi could offer a changed app that installs over the real one | Closed: signed with the pilot's own key, made in a container without a network, after the build. Tested: own certificate, the same one the second time. The download over Wi-Fi is not encrypted, opens only on request and for half an hour; the guide recommends the cable. Android refuses a changed app over the installed one |
| 32 | Low | The mail for a change of address reads like a sign-in mail and does not say that the address is about to change, or to what. Other sessions go on afterwards, also a stolen one | Closed: the mail names both addresses and says what to do if it was not you. The app signs out all other devices and says so if that fails. Mail and sign-out tested on the pilot, the app's part read |
| 33 | Low | Two names can still look the same: a joiner between two emoji or between Arabic letters that do not join, an emoji style mark, hidden tags behind a black flag, a few rare signs, letters of other alphabets | Accepted, see below. Tested |
| 34 | Low | The new daily clean-up waited for busy rows and could meet a sign-out or a deletion in a circle (3 of 18 runs under load) | Closed: it skips busy rows everywhere. Tested with load and with forced overlaps |
| 35 | Low, medium if public | 20,000 accents in a name took the server 1.2 seconds; many at once slowed everybody | Closed: at most 6,000 characters or 24,000 bytes, about 0.1 seconds |
| 36 | Low | A private server told strangers which addresses are invited | Closed at the pilot's gateway: one answer for all, sent before the sign-in service looks at the request, so its time tells nothing either (measured, also with recovery codes). Signing in with a password, whose time told it too, is closed there. A hosted private server would still tell, see finding 7 |
| 37 | High, iPhone only | iOS kept replies of the server in a cache file without encryption: words of letters, the email address and a token were readable, also after somebody else signed in. Found by `tools/ios/storage.mjs` in the simulator; the app has not been given to anybody with an iPhone | Closed, confirmed on Apple's simulator on `8c8aa07` with letters exchanged, not on a real iPhone: at its start the app deletes the files an older version left and replaces the cache by one without space (`plugins/no-reply-cache.js`); the build stops if Expo's start file looks different. Every request also asks that its reply is not stored, and neither sends nor keeps cookies (`src/data/client.ts`) |
| 38 | Low | `thenote://_sitemap` showed the names of the app's pages to anyone, no data | Switched off in the configuration. This link, like any that leads nowhere, opens a page of ours: tried in the built app on Android 7 and 16 |
| 39 | Low | Signing out could be undone: the letters went first and the session last, so an app ended in between was signed in again at the next start. With an expired token the library waited for the network first and then ended whatever session was there, also that of the next person | Closed: the app takes the session off the phone first, without network, and tells the server afterwards. The app is ended, or the key store fails, at every single write in `tests/data/leaving.test.ts`. Whoever leaves while there is no connection may stay in the server's list of devices; its tokens are gone from the phone |
| 40 | Low | The answer to a change of address that came after signing out signed the person in again | Closed: it only counts while the same person is signed in. Same test file |
| 41 | Medium | An answer that came after signing out could still sign the last person in again, or put out whoever had signed in since, with their drafts: a code to confirm who one is, the request for the codes of a new address, a renewal begun at that very moment, the second try to sign out other devices. Not new: these were there before the changes of findings 39 and 40 | Closed at one place (`src/data/auth.ts`, `client.ts`): only a sign-in itself puts a new session on the phone, and only if nothing changed since it began; the library may only renew the session that is there; calls in somebody's name run in a client of their own. Reproduced first; 12 deliberate breaks all noticed (`tests/data/leaving.test.ts`). Two reviewers checked it |

## Decided
- An address a guardian enrolled cannot join as a teen or adult. So any guardian can hold up an address for 30 days. Enrolling it again does not extend
  that; removing the enrolment and starting over with a new consent does. It also stops a child who turned 13 before joining. Support resolves it.
- An address of a child who left stays locked for 12 months, also when the child turns 13 in that time. Support can lift it, see `MODERATION.md`.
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
| Someone who changes the address **before** the store lowers them can leave and join again as an adult with the earlier one. Tested. After the signal this is closed: the earlier address is locked too, for 12 months (`…0800_earlier_addresses`) | Low | Closing it would mean keeping the earlier addresses of every adult | Yes, at that price | A teen can get adult features until the next signal | Accept |
| Lowering the age needs no fresh code (26) | Low | A code would let a child refuse the signal | No | An unlocked phone can cost someone the account; an appeal stops the deletion | Accept. Send an email when an account is locked, once there is a sender |
| Removing a letter or warning someone can hint at a report | Low | An action that works can be noticed | No | The writer may guess who reported | Accept; `MODERATION.md` tells moderators to weigh it |
| An adult can conclude that someone is 12 from an accepted request without a connection | Low | The guardian has to agree first | Yes | Only once age 12 opens | Before that: tell every sender that a connection can take a while |
| The age lock knows the addresses an account had while it was locked, not an address of the same person that the account never had | Low | Without identity checks nobody can know it | No | A locked child or teen can join as someone older with another mailbox, until the store or a guardian says otherwise | Accept |
| Two locked accounts used the same address one after the other: when the second one's lock ends by birthday, appeal or the guardian's deletion, that address is free for the first one too | Low | One row for each address, and one mailbox is mostly one person | Yes | A locked child or teen can join as someone older with an address that somebody now older has used since | Accept |
| Whoever owns a mailbox that a locked account used before is refused as well | Low | The server cannot tell the child from the owner of the mailbox | No | A few support requests | Accept. Support lifts it (`MODERATION.md`) |
| A child who left stays locked for 12 months, also past 13 | Low | Otherwise leaving would lift the lock | Yes | A few support requests | Keep the date of the 13th birthday with the hash and end the lock then |
| A guardian can hold up an address by enrolling it again | Low | Guardians must be able to start over | Yes | A nuisance for one address; needs a paid or checked consent each time | Accept. Support removes it |
| A child can stay locked after 13 while the store reports an old age | Low | The store's word can only lower | No | An appeal is needed | Accept |
| An account can move to a locked or refused address | Low | It already existed, so it gains nothing | Yes | None known | Accept |
| A guardian sees name and age group of someone their child asked, and that the request ends when that account is deleted | Low | The guardian decides about that person | No | Shows no other action of that person | Accept |
| A legal hold keeps the address from the day it began | Low | Evidence should not change | Yes | A later address is missing from the hold | Accept. A child-safety report follows the change by itself |
| On the day someone's age group changes, their first call can meet two other calls in a circle. The database cancels one of them completely | Low | Nothing is lost or half done, and repeating is safe. More locks would bring new circles | Yes | A short delay: the app repeats the call by itself | Accept. The other circle, with the daily clean-up, is closed: it skips whoever is busy |
| A phone that was away for more than 90 days is signed out if somebody copied its sign-in and kept using it; the copy stays signed in | Low | The proof of the copy, the used token, is removed after 90 days | Yes | The thief can go on reading | "Sign out other devices" ends it. Longer storage for everybody was not worth it |
| Whoever knows the review password can delete the review account. Changing the password is closed. Tested | Low | A made-up account without real letters | Yes | Store reviewers are locked out until it is made again | Accept |
| `seed.sql` does not refuse a new, empty hosted project | Low | It never runs by itself | Partly | Test consent would count, so age 12 would be open | Check `environment = 'production'` after every deployment |
| Drafts are lost when another device ends the session | Low | A lost phone must be wiped | No | Lost drafts, no exposure | Accept; the app warns first |
| The word filter knows English only | Low | A small net, not moderation | Yes | Abuse in other languages is found by reports only | Add phrases with each new language |
| The browser preview is not encrypted | Low | For development only | – | None: production builds leave it out | Accept |
| Someone who says they are a teen can leave and join again as an adult. Tested | Low | The age is what people say; only the store or a guardian contradicts it | Yes | A teen can get adult features, as with a wrong first answer | Decide before a public release whether to keep the address hash here too |
| A request that comes back after a suspension shows that its sender was suspended | Low | A cancelled one never comes back | No | Shows a decision of the moderators, nothing a recipient did | Accept |
| Names that look alike (33) | Low | Emoji and some scripts need these characters | Partly | Someone can copy the look of a name | Accept. Nobody connects without a yes; blocks and reports help |
| The pilot has one shared limit for sign-in (30) | Low | Two people at home. About 1,200 tries for each code of eight digits, or one chance in 80,000 | Partly | None, pilot only. A hosted project has its own limits | Accept |
| The pilot's policy pages, and the app download while it is open, are not encrypted | Low | A browser does not know the pilot's certificate | Partly | Someone attacking the Wi-Fi could change them | Accept at home. Install by cable; everything the app itself sends is encrypted and checked |
| The key of the encrypted backups lies on the same computer | Low | The backup runs by itself | No | Whoever has the computer has the letters anyway. Copies elsewhere are unreadable without the key | Accept. The scripts refuse to put the key beside the copies as far as they can see it |
| The app switcher: Android 10, and by assumption 9, shows the page while the finger of the swipe is down; so does a split screen when going straight to the switcher. iPhone: the kept picture is blank for one page, dark theme, on one simulator; the view while the finger is down was not seen | Low | Nothing tells the app of that swipe in time. In a split screen the page may still be in use | Partly | Someone who looks at, or holds, the unlocked phone can read that letter | Accept. Android 7, 9 and 10 forbid screenshots, so the kept picture is blank (DECISIONS 44) |
| The password of the pilot's signing key lies beside the key in `.pilot` | Low | Acceptable at home: whoever can read that folder can read the server's secrets as well | Yes | None: a store build must use another key, kept by the store or in a password manager | Accept for the pilot. Never use this key for a published app |
| Old pilot backups stay when the pilot is not started any more, or after `erase`: a new server does not recognise the old one's | Low | Nothing runs while the pilot is off, and `erase` must not take the last copy | Partly | None, pilot only. On the paid plan the host's backups expire by themselves; our own of a hosted server must be removed after 7 days | When the pilot ends, delete its folder in `backups/` by hand |
| Changing the address needs both mailboxes | Low | Otherwise a stolen session could take the account | No | Whoever lost the old mailbox needs a recovery code made at least 7 days before, or loses the account | Accept. Support gives no account back by hand (DECISIONS 37) |
| Only the app, not the server, stops a version that is too old | Low | It protects against faults, not attackers; the server checks every call anyway | Yes | A changed app can ignore it and gains nothing | Accept. Blocking, reporting, leaving and taking one's data work in an old version too |
| The mailbox on the home screen shows that a note, question or answer is unopened, and its record is not encrypted | Low | The home screen has to draw it while the app is closed, and showing it is its purpose | No | Whoever sees the unlocked phone learns that much, never from whom or what. The writer learns nothing | Accept. Each person puts it up themselves; the app says beside it what others can see |
| Whoever takes the key of the iPhone's mailbox out of the Keychain can ask which picture it shows, until the session ends | Low | The widget has to ask while the app is closed, and a key that can only look is the least it can hold | Partly | That something is unopened and of which kind; by asking again and again also when mail arrives and when its owner opens it, for as long as the session lives, which has no fixed end. No letter, name or number, and nothing can be changed | **Accepted by the owner on 2026-12-30 for the private pilot only, not for a public release** ([KNOWN_LIMITATIONS.md](KNOWN_LIMITATIONS.md#what-blocks-a-release)). Signing out with a connection ends it, or ending the session under Devices |
| Whoever signs out without a connection leaves the key's hash on the server until the session ends there | Low | The phone must forget at once and can't wait for a network | No | The key is gone from the phone, but a copy somebody made before keeps working until that session is ended, for example under Devices after signing in again | **Accepted by the owner on 2026-12-30 for the private pilot only, not for a public release** ([KNOWN_LIMITATIONS.md](KNOWN_LIMITATIONS.md#what-blocks-a-release)) |

Two entries of that list, no push notifications and English only, are not about security.

**Libraries.** `npm audit --omit=dev` lists 24 entries (2 high, 22 moderate, none critical; run again on 2026-12-23) from four packages. The number changes as advisories do. `glob` and `minimatch` belong to build and
test tools and read only our own files. `css-what` and `domutils` come with `react-native-svg` for style sheets inside SVG files, which the app
does not use: checked on 2026-12-23, neither they nor `css-select` are in the exported Android or iOS code. Nobody outside can reach any of them. The offered fix goes back to old major versions; wait for new ones instead.

## Before release
- [x] Findings 1, 2, 4, 5 and 6 closed (local stack)
- [x] Findings 8 and 12 to 20 closed (local stack)
- [x] The reviewer has checked the second round (8, 9, 12 to 18)
- [x] The reviewer has checked the third round (13, 19, 20, and the changes to 8, 12 and 16)
- [ ] Hosted project: the triggers on `auth.users` and `auth.identities` listed in `DATABASE.md` exist, and a password sign-up for a test address cannot sign in
- [ ] Hosted project: code-only text in every mail template, no wildcard redirect
- [ ] Hosted project: hook on, hosted rate limits kept (never push `config.toml`: its limits are for tests), CAPTCHA, `environment = 'production'`
- [x] Findings 21 to 25 closed (local stack), checked by the reviewer
- [x] Findings 28, 29, 31 and 32 closed, checked by the reviewer
- [ ] Every later migration that adds a function checks the rights again. The check in the last migration runs once and misses a moderator function given to signed-in people only
- [ ] Hosted project: codes of eight digits; two-step enrolment, realtime and file storage off; only the schema `public` in the data API
- [ ] `consent-webhook` deployed with `--no-verify-jwt`, like `report-alert`; otherwise the provider's calls are refused
- [ ] `purge_expired()` scheduled and checked; nothing runs it today, so no retention period holds yet
- [x] On a virtual Android phone: database file unreadable, wipe on sign-out, account switch ([QA_RESULTS.md](QA_RESULTS.md))
- [x] On Apple's simulator: files, cookies and the reply cache hold no letter, address or token, also after somebody else signs in
- [ ] The picture in the app switcher: covered in the code (`PrivacyCover`, `plugins/private-recents.js`), with the limits named above. Seen on virtual phones with Android 7, 8, 9, 10, 11, 13, 14, 15 and 16 ([QA_RESULTS.md](QA_RESULTS.md#app-switcher-on-android)). iPhone: in the simulator (iOS 26.4) the picture iOS keeps is blank for one page (Write with the keyboard open, dark theme, the typed words scrolled out of view); not seen: words being hidden, a received letter, the light theme, the view while the finger is down, a real iPhone
- [ ] The same checks on a real iPhone, there also the Keychain item of the mailbox after signing out
- [x] Independent review of the iPhone's looks: design, server, app and widget accepted, 2026-12-30 ([AGENT_REVIEWS.md](AGENT_REVIEWS.md))
- [ ] Store age signals with real accounts. On iOS the code takes an upper bound of 13 as "under 13"; confirm what Apple really sends
- [ ] Review account made as in `DATABASE.md`; its password is only in the store consoles. Remove the flag when it is not needed
