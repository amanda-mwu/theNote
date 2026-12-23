# Requirements matrix

An independent comparison of the app with the owner's original brief, made 2026-12-23 on commit `8c54e57`. Section numbers are those of the brief.

| Status | Means |
|---|---|
| Verified | A check that can fail covers it. **[run]**: I ran it on this commit. **[record]**: the check exists and I read it, but its passing result comes from [QA_RESULTS.md](QA_RESULTS.md), for the same app and server code. I didn't repeat it |
| Built, not verified | In the code, which I read. No check covers it, or nobody has looked at it on a phone since |
| Partial | Some of it is missing or was simplified |
| Missing | Not there |
| Blocked externally | Needs the named account, money, lawyer or hardware |
| Deferred by decision | Left out on purpose; the place that says so is named |

What I ran: `npx jest` (368 passed, 0 skipped, 12 of them against the local server), typecheck, lint, and a contrast calculation.
What I didn't run: database tests, phone journeys, builds, direct database queries. "journey 03" means `.maestro/03-…yaml`.
Paths without a folder are in `src/`; `db/`, `data/`, `screens/`, `domain/` followed by `.test` are in `tests/`. `0500:54` means
`supabase/migrations/20261223000500_…sql`, line 54.

## 6. Architecture

| Requirement | Status | Evidence | What is missing |
|---|---|---|---|
| Expo, React Native, Expo Router, one package manager | Verified | [run] `package.json`, one `package-lock.json`; typecheck and lint clean | |
| TypeScript strict | Verified | [run] `npm run typecheck` | |
| Supabase, Postgres, email-code sign-in | Verified | [run] `data/live.test.ts:148-348` | |
| Row-level security, server functions | Verified | [record] `db/access.test.mjs:47,60,164`; `0200:594-612` | |
| Encrypted SQLite, system key store | Verified | [run] `data/device.test.ts:89-201`; [record] file read on a virtual phone | iPhone not checked |
| Full-text search | Deferred by decision | `app.config.ts:142` has FTS off; DECISIONS 12: scan of normalised text | |
| State split: server, stored, screen | Built, not verified | `data/scope.ts`, `state/`, zustand | |
| Animations on the native thread, own vector art | Built, not verified | Reanimated in `ui/components/`, `art/*.tsx` | |
| Local, staging and production settings | Verified | [run] `data/device.test.ts:339-356`; `eas.json:5-25` ("preview" is staging) | A staging server needs an account |
| `.env.example`, no server key in the app | Verified | [run] `data/device.test.ts:356` refuses secret keys | |

## 7 and 8. Look and brand

| Requirement | Status | Evidence | What is missing |
|---|---|---|---|
| Eight palette colours exactly as given | Verified | [run] read against the brief: `ui/theme/palette.ts:2-11` | |
| Complete dark palette | Built, not verified | `ui/theme/colors.ts:79`; [record] photographed | |
| Serif headings, sans body, handwriting sparingly | Built, not verified | Fraunces, Nunito Sans, Caveat (open licences), `ui/theme/typography.ts` | |
| Spacing, corners, shadows as tokens | Built, not verified | `ui/theme/tokens.ts:1-40` | |
| App icon: folded envelope, diagonal fold, flower seal | Built, not verified | `assets/source/icon.svg`, dark and tinted versions | |
| Android adaptive and one-colour icon | Built, not verified | `assets/images/adaptive-*.png` | |
| iPhone icons | Built, not verified | `assets/images/icon*.png` | Never seen on an iPhone |
| Splash, light and dark | Built, not verified | `assets/images/splash*.png` | |
| Brand mark | Built, not verified | `art/BrandMark.tsx` | |
| Empty-state illustrations | Built, not verified | `art/Illustration.tsx`, used by every `EmptyState` | |
| Envelopes, stamps, seals, paper details, navigation icons | Built, not verified | `art/EnvelopeParts.tsx`, `StampArt.tsx`, `SealArt.tsx`, `StationeryArt.tsx`, `Icon.tsx` | |
| Store graphics | Built, not verified | `assets/store/feature-graphic.png`, 6 Android pictures | |
| No placeholders, emoji icons or foreign artwork | Verified | [run] search of `src`, `site`, `scripts`: no TODO, lorem or "coming soon" in the app | Marked gaps in `site/` wait for the owner |
| Taglines | Partial | `site/index.html:24`, `STORE_LISTING.md:40` | The main tagline appears nowhere inside the app |

## 9. Navigation

| Requirement | Status | Evidence | What is missing |
|---|---|---|---|
| Home, Questions, Archive, People | Verified | [record] journeys 02, 03, 06; `app/(tabs)/_layout.tsx` | |
| Prominent Write button | Verified | [record] journey 02; `app/(tabs)/_layout.tsx:71` | |
| Way to profile, settings, stamp book, personalisation, privacy, help | Built, not verified | `app/settings/index.tsx:23-53`, `app/(tabs)/index.tsx:108` | |
| Android back | Verified | [record] journey 03; `ui/useHardwareBack.ts` | |
| Keyboard and safe areas | Built, not verified | `ui/components/Screen.tsx:36`, `Overlays.tsx:53` | |
| Small phones, 200% text | Verified | [record] photographed; [run] `domain/typography.test.ts:22` | |
| Large phones, tablets, rotation | Built, not verified | `app.config.ts:50,57`, width limit in `tokens.ts:18` | Nobody has looked at them |

## 10. First start and sign-in

| Requirement | Status | Evidence | What is missing |
|---|---|---|---|
| Three intro pages with the given words | Built, not verified | `app/(start)/welcome.tsx`, words read against the brief; journey 01 sees the first page only | |
| Skip | Verified | [record] journey 01; `welcome.tsx:56` | |
| Create account, sign in, code, stay signed in | Verified | [record] journey 01; [run] `data/device.test.ts:230-311`, `runtime.test.ts:20-49` | |
| Never tells whether an address has an account | Verified | [run] `data/live.test.ts:204` | The sign-in service itself can be probed (SECURITY, finding 7) |
| Account recovery with a code | Verified | [run] a new sign-in brings everything back, `data/sync.test.ts:16` | |
| Recovery when the mailbox is lost | Missing | `RECOVERY.md:6` says to change the address first | The app has no way to change it: `app/settings/account.tsx:67` only shows it |
| Sign out | Verified | [run] `data/runtime.test.ts:121-156` | |
| Terms, also after a change | Verified | [run] `data/live.test.ts:233`; `app/terms.tsx` | |
| Privacy policy before joining | Built, not verified | `app/(start)/profile.tsx:130-133` | Opens only when the build has a website address |
| Neutral age question before the address | Verified | [run] `screens/start/age.test.tsx:19-39`; [record] journey 01 | |
| No notification or contacts request | Verified | [record] journeys 01, 07; permission list in QA_RESULTS | |
| Name, avatar, favourite paper | Verified | [record] journey 01; `profile.tsx:109-125` | |
| Add someone, practise or look around | Verified | [record] journeys 01 and 06; `app/(start)/first-steps.tsx:40-44` | The practice letter has no journey |
| Practice that can't send | Verified | [run] `data/device.test.ts:379-386` | |

## 11. IDs and connections

| Requirement | Status | Evidence | What is missing |
|---|---|---|---|
| Internal id never shown as public id | Verified | [record] `db/account.test.mjs:25` | |
| Note ID: short, random, unique, can be replaced | Verified | [record] `db/account.test.mjs:84`, `parity.test.mjs:56`; `features/settings/NoteIdSection.tsx` | |
| Exact lookup, adults only | Verified | [record] `db/people.test.mjs:14,63`; DECISIONS 7 | |
| No directory, no enumeration, limits | Verified | [record] `db/people.test.mjs:14,63,118`, `promise.test.mjs:199` | |
| One-time invitation code | Verified | [record] `db/people.test.mjs:83`, `concurrency.test.mjs:84` | |
| Invitation link | Partial | [record] journey 06; `features/people/codes.ts:5` | Only `thenote://`. Many mail and chat apps don't make that tappable, and it does nothing without the app. A web link needs a domain; the page for it can be built now |
| QR code (first brief) | Built, not verified | `features/people/InvitationCard.tsx:77`; DECISIONS 13 | Nobody has scanned it with a phone |
| Both accept | Verified | [record] `db/people.test.mjs:141`; journey 06 | |
| Pending list, take back, decline | Verified | [record] `db/people.test.mjs:49,74` | |
| Remove, block, unblock | Verified | [record] `db/people.test.mjs:181`; journey 06 | |
| Report a person, also from a request | Verified | [record] `db/people.test.mjs:229` | |
| Address never shown in a search | Verified | [record] `db/people.test.mjs:14` | |
| Labels: Partner, Friend, Best friend, Parent, Child, Sibling, Family, Someone special, Custom | Verified | [record] `db/people.test.mjs:158`, `parity.test.mjs:21`; `domain/catalog.ts:50-59` | |
| Private nickname | Verified | [run] `data/outbox.test.ts:437`, `live.test.ts:178` | |
| Paper for that person | Built, not verified | `features/people/PrivateDetails.tsx:56` | |
| Colour for that person | Built, not verified | `PrivateDetails.tsx:50`, six colours | |
| Favourite person | Built, not verified | `PrivateDetails.tsx:37` | |
| Notifications for that person | Partial | `PrivateDetails.tsx:43` "Quiet"; [run] `screens/letters/lists.test.tsx:100` | Changes only where letters stand on Home. The app sends no notification about people, so there is nothing else to mute. Not written down |
| Label gives no rights | Verified | [record] `db/people.test.mjs:158`; labels are read by no permission check | |

## 12. Home

| Requirement | Status | Evidence | What is missing |
|---|---|---|---|
| Greeting | Verified | [record] journey 01; `app/(tabs)/index.tsx:23,105` | |
| Received letters as envelopes | Verified | [record] journey 02 | Questions stand here too, not only notes |
| Envelope shows name, date, design, stamp or seal; no text | Verified | [run] `screens/letters/lists.test.tsx:37` | |
| Sent | Built, not verified | `index.tsx:136`, `app/sent.tsx` | |
| Drafts | Verified | [run] `screens/letters/lost-words.test.tsx:100`, `kept-words.test.tsx:102` | |
| Filter by person | Built, not verified | `index.tsx:34` | |
| Settings, stamp book | Built, not verified | `index.tsx:108-109` | |
| No loud unread counter | Verified | [run] read: the only number is the count of one's own drafts, `index.tsx:137` | |
| Empty text, action without people | Verified | [record] journey 01; `index.tsx:92-96` | |
| Hundreds of letters | Verified | [record] 10,000 on a virtual phone; [run] `data/hooks.test.tsx:41` | |
| Offline and server error | Built, not verified | `features/letters/status.tsx`; [run] state logic only, `data/runtime.test.ts:27,38` | |

## 13. Notes

| Requirement | Status | Evidence | What is missing |
|---|---|---|---|
| Choose the person | Verified | [record] journey 02 | |
| Choose paper, envelope, stamp, seal | Built, not verified | `app/write.tsx:210`, `features/write/EnvelopeChoices.tsx`; sending the style: [record] `db/letters.test.mjs:15` | |
| Preview | Built, not verified | `write.tsx:162` | |
| Save and edit a draft | Verified | [run] `data/hooks.test.tsx:114`, `screens/letters/write.test.tsx:76` | Saves by itself; there is no "Save draft" button |
| Confirm person and content | Verified | [run] `screens/letters/write.test.tsx:41`; `write.tsx:170` | |
| 1,500 characters | Partial | [run] `domain/domain.test.ts:28-37`; [record] `db/parity.test.mjs:89` | Counts code points. A family emoji counts as up to seven, not as one "visible character" |
| Emoji, several lines, other scripts | Verified | [run] `domain/domain.test.ts:33`, `data/search.test.ts:47,52` | |
| Count only near the limit | Verified | [run] `domain/domain.test.ts:42` | |
| An idea never replaces typed words | Verified | [run] `screens/letters/write.test.tsx:92` | |
| Fold, put in envelope, seal, stamp | Built, not verified | `ui/components/EnvelopeSealing.tsx` | |
| "Tucked away for …" only after the server accepted | Verified | [run] `write.test.tsx:41-57`, `data/outbox.test.ts:23` | |
| Shows an earned stamp | Verified | [run] `data/live.test.ts:165`; `features/write/Sending.tsx:121-130` | |
| No double sending | Verified | [run] `write.test.tsx:41`, `data/outbox.test.ts:34-81`; [record] `db/concurrency.test.mjs:15` | |
| Envelope opens, paper and text appear | Verified | [run] `screens/letters/letter.test.tsx:44`; [record] journey 02 | |
| Favourite | Built, not verified | `ui/components/Celebrate.tsx:82`; saving: [run] `data/outbox.test.ts:389-429` | |
| Archive ("Put away") | Built, not verified | `features/letters/LetterMenu.tsx:28,51` | |
| Report the letter | Verified | [record] `db/safety.test.mjs:19`; `app/report.tsx` | |
| No reply field; a separate "Write a note of your own" | Verified | [run] read: `app/letter/[id].tsx:137` is the only way on | |
| Sender learns nothing | Verified | [run] `letter.test.tsx:31`; [record] `db/letters.test.mjs:102`, `promise.test.mjs:67` | |

## 14. Questions and answers

| Requirement | Status | Evidence | What is missing |
|---|---|---|---|
| Person, paper, stamp, preview, draft, send | Verified | [record] journey 03; [run] `write.test.tsx:84` | |
| 400 characters | Verified | [run] `domain/domain.test.ts:37`; [record] `db/letters.test.mjs:28` | |
| Received, sent, answered lists | Built, not verified | `app/(tabs)/questions.tsx` | |
| Kept for later | Built, not verified | `questions.tsx:31`, `letter/[id].tsx:132`; private state: [record] `db/letters.test.mjs:134` | No journey taps it |
| Drafts | Partial | `questions.tsx:25,54` | The button opens all drafts, notes included |
| Unfinished answer saved privately, continued later | Verified | [record] journey 03; [run] `kept-words.test.tsx:102` | |
| Draft survives a lost question or another phone's answer | Verified | [run] `lost-words.test.tsx:69-82`, `outbox.test.ts:339-356` | |
| Send the answer once | Verified | [run] `letter.test.tsx:72`, `outbox.test.ts:328`; [record] `db/letters.test.mjs:79` | |
| Archive a question | Built, not verified | `LetterMenu.tsx:51` | |
| "Take all the time you need." | Built, not verified | `letter/[id].tsx:126` | |
| No waiting time, reminder, or hint for the sender | Verified | [record] `db/promise.test.mjs:67`; [run] `letter.test.tsx:31` | |
| Question and answer stay together, for both | Verified | [run] `data/live.test.ts:165` | |
| Question looks different from answer | Built, not verified | `features/letters/LetterText.tsx:22` | |
| Not a chat: one answer only | Verified | [record] `db/letters.test.mjs:79`, `concurrency.test.mjs:34` | |
| 24 or more prompts in 8 groups, with the 5 examples | Verified | [run] `domain/domain.test.ts:50`; 32 in `domain/prompts.ts` | Offered for questions only, not notes |

## 15. Archive and search

| Requirement | Status | Evidence | What is missing |
|---|---|---|---|
| Views: Notes, Questions, Favorites | Verified | [run] `lists.test.tsx:115`, `search.test.ts:91` | "Archive" holds every letter; what was archived is a mark and a filter |
| Filter: person | Verified | [run] `lists.test.tsx:115`, `search.test.ts:91` | |
| Filter: sent, received | Verified | [run] `search.test.ts:91` | |
| Filter: favourites | Verified | [run] `search.test.ts:91` | |
| Filter: answered | Verified | [run] `search.test.ts:91` | |
| Filter: type | Verified | [run] `lists.test.tsx:115` | |
| Filter: date | Partial | [run] `lists.test.tsx:115`; `features/archive/filters.ts` | Fixed periods (30 days, 3 months, a year); no dates of one's own |
| Searches notes, questions, answers, names, nicknames | Verified | [run] `search.test.ts:73`, `kept-words.test.tsx:124` | A sealed letter is found by name only, so that a word inside can't give it away |
| Case, accents, other scripts, special characters | Verified | [run] `search.test.ts:24-85` | |
| Fast, on the device | Verified | [run] `search.test.ts:129`: 10,000 letters, 8 to 12 ms on this computer; [record] 0.1 s on a virtual phone | No physical phone |
| Highlight | Verified | [run] `data/hooks.test.tsx:23`; bold, underline and colour, `features/letters/Marked.tsx` | |
| Pages | Verified | [run] `search.test.ts:114` | |
| Clear empty result | Built, not verified | `app/(tabs)/archive.tsx:75` | |
| No search history | Verified | [run] read: the words live only in the screen's state, `archive.tsx:27` | |
| Reopen | Built, not verified | `letter/[id].tsx` | |
| Restore | Built, not verified | `LetterMenu.tsx:28` with Undo | |
| Add and remove favourite | Verified | [run] `outbox.test.ts:389-429` | |
| Delete one's own copy, explained | Verified | [run] `letter.test.tsx:53`, `sync.test.ts:69` | |
| Back to the same results | Built, not verified | The tab stays open, `archive.tsx:16` | |
| Archiving or deleting never changes the other side | Verified | [record] `db/letters.test.mjs:102,125` | |

## 16. Stamps and stationery

| Requirement | Status | Evidence | What is missing |
|---|---|---|---|
| Free: Little Heart, Sprout, Moon | Verified | [record] `db/account.test.mjs:25`; `catalog.ts:31-33` | |
| Paper Crane at 1 day | Verified | [run] `live.test.ts:165`; [record] `db/letters.test.mjs:154` | |
| Strawberry 3, Sleepy Cat 5, Teacup 8, Firefly 12 | Verified | [record] `db/letters.test.mjs:154`, `parity.test.mjs:21` | |
| Wildflower 16, Crescent Moon 21, Tiny Planet 28, Golden Envelope 36 | Verified | [record] `db/letters.test.mjs:154`, `parity.test.mjs:21` | |
| Never in a row, never reset, one a day in UTC | Verified | [record] `db/letters.test.mjs:154-188` | |
| Failed, repeated, practice, answers, opening: nothing earned | Verified | [record] `db/letters.test.mjs:154`, `concurrency.test.mjs:15,74`; [run] `device.test.ts:386` | |
| Decided on the server, can't be claimed | Verified | [record] `db/letters.test.mjs:154`, `access.test.mjs:164` | |
| Unlocks stay private | Verified | [record] `db/access.test.mjs:164` | |
| Use an earned stamp, keep a favourite | Built, not verified | `app/stamps.tsx:43`, `app/personalize.tsx:59` | |
| Album, outlines of locked stamps, kind words | Built, not verified | `features/stamps/AlbumPage.tsx` | |
| Celebration, can be switched off | Built, not verified | `Sending.tsx:121`, `app/settings/appearance.tsx:37` | |
| Papers: Meadow, Sunset, Midnight, Sunday Morning, Little Garden, Cloud Nine | Built, not verified | `catalog.ts:5-11`, `StationeryArt.tsx:31-173` | |
| Each: paper colour, envelope colours, accent, detail | Built, not verified | `ui/theme/stationery.ts:37-103`; the envelope's shape is chosen apart | |
| Each: readable text | Verified | [run] calculated for all 12 papers, light and dark: text at least 10.7:1, small text 6.3:1, accent 5.6:1, envelopes 5.2:1 | No test keeps it that way |
| No purchases | Verified | [run] read: no store or payment package in `package.json` | |
| Ready for paid collections without rebuilding | Partial | Plan in `PRODUCT.md`; comment in `catalog.ts:3` | The comment promises a `collection`; no such field exists in the app or database. Only stamps have an owner check on the server; papers, envelopes and seals don't |

## 17. Animations

| Requirement | Status | Evidence | What is missing |
|---|---|---|---|
| Envelope opening and letter reveal | Built, not verified | `EnvelopeOpening.tsx`, 1.7 s in all | |
| Folding, seal, stamp | Built, not verified | `EnvelopeSealing.tsx`, 3 s in all | |
| Favourite | Built, not verified | `Celebrate.tsx:82` | |
| Collectible | Built, not verified | `Celebrate.tsx:44` | |
| **Archive transition** | **Missing** | A search for list and leaving animations in `src` finds none | A letter that is put away vanishes at once; only a message appears |
| Button feedback | Built, not verified | Colour change in `Button.tsx:52`, slight shrink of cards in `LetterCard.tsx` | |
| Loading | Built, not verified | `States.tsx:64` | |
| 200 to 550 ms, skippable | Built, not verified | `tokens.ts:21`; the two long ones are made of short steps and a tap ends them | |
| Reduced motion, animations off, vibration off | Built, not verified | `ThemeProvider.tsx`, `ui/useRun.ts:10`, `appearance.tsx:28-37` | No test switches them |
| Interrupted | Built, not verified | A second tap finishes, `EnvelopeOpening.tsx:38` | |
| Slower phones | Built, not verified | – | Never measured on one |

## 18. Notifications

| Requirement | Status | Evidence | What is missing |
|---|---|---|---|
| Off until switched on | Verified | [run] `runtime.test.ts:224`; [record] journey 07 | |
| Daily reminder at a chosen time | Verified | [record] journey 07: scheduled | Nobody has waited for one to appear |
| Nothing private, no pressure, no push | Verified | [run] fixed text in `data/reminders.ts`; DECISIONS 11 | Text differs from the example, which would claim that a letter waits |
| Ends with sign-out, deletion, lost permission | Verified | [run] `runtime.test.ts:91,122` | |

## 19. On the device and between devices

| Requirement | Status | Evidence | What is missing |
|---|---|---|---|
| Letters, answers, drafts, settings, queue kept encrypted | Verified | [run] `device.test.ts:89-171`; [record] files read on a virtual phone | |
| What stays and what follows is written down | Verified | [run] read: `PRIVACY.md:10`, `RECOVERY.md:5` | |
| Another device gets everything back | Verified | [run] `two-devices.test.ts:22`, `sync.test.ts:16`; [record] journey 02 (sign-in after another person) | |
| Read, search, write offline | Verified | [run] `runtime.test.ts:27`; [record] journey 04 | |
| Queue goes out later, once, also after a crash | Verified | [run] `outbox.test.ts:34-98`; [record] journey 04 | |
| States: draft, waiting, sent, failed, needs attention | Verified | [run] `outbox.test.ts:115-162`, `unsent.test.tsx:35-77` | Failed and "needs a look" are one state with a reason |
| No duplicates, limited retries, conflicts | Verified | [run] `outbox.test.ts:108-138,339` | |
| Pages saved whole, only changes, deletions stay | Verified | [run] `sync.test.ts:16-84` | |
| Permission checked again when sending | Verified | [run] `outbox.test.ts:138`, `live.test.ts:193`; [record] `db/promise.test.mjs:136` | |
| Two accounts on one phone never mix | Verified | [run] `runtime.test.ts:174-200`, `hooks.test.tsx:95` | |
| Files and keys gone after sign-out | Verified | [run] `runtime.test.ts:122-145`; [record] on a virtual phone | |
| Child: only sends with a live check | Verified | [run] `outbox.test.ts:453-506` | |

## 20. Database

| Requirement | Status | Evidence | What is missing |
|---|---|---|---|
| All listed models, some combined | Verified | [record] 28 tables in `0100`, read; combinations in DECISIONS 3 to 5 | Devices are the sign-in sessions |
| Keys, checks, indexes, transactions, migrations | Verified | [record] `db/performance.test.mjs:48`, CI resets from nothing | |
| Row-level security and policies | Verified | [record] `db/access.test.mjs:47,164` | |
| Safe functions | Verified | [record] `db/access.test.mjs:60-97` | |
| **Generated database types** | **Missing** | Hand-written `domain/types.ts` and `data/api.ts` | `db/parity.test.mjs` compares catalogues, limits, errors and ages, but not the shape of replies. Not in DECISIONS |
| No access to others' archive, letters, drafts, read state | Verified | [record] `db/access.test.mjs:164-265`, `letters.test.mjs:102`; drafts never leave the phone | |
| No false sender, stamps, guardian approval, second answer; blocked can't send | Verified | [record] `db/letters.test.mjs:57,79,154`, `family.test.mjs:46`, `concurrency.test.mjs:49` | |
| Made-up seed people only | Verified | [record] `db/security.test.mjs:646`; `seed.sql` | |

## 21. Security and privacy

| Requirement | Status | Evidence | What is missing |
|---|---|---|---|
| Least rights, closed by default | Verified | [record] `db/access.test.mjs:35-97` | |
| Session expiry and revocation | Verified | [run] `live.test.ts:219`; [record] `db/access.test.mjs:104-129` | |
| Safe recovery | Verified | [record] `db/security.test.mjs:49-162` | See "mailbox is lost" in 10 |
| Input checks, limits | Verified | [record] `db/letters.test.mjs:28-46,196`, `concurrency.test.mjs:92` | |
| Encryption on the way | Blocked externally | Production refuses plain http: [run] `device.test.ts:356` | Hosted server |
| Errors and logs without private text | Verified | [run] `device.test.ts:394`; [record] phone log read | |
| Dependency review | Partial | `check:config` in CI looks at versions | No scan for known weaknesses, in CI or on record |
| Export | Verified | [run] `live.test.ts:348`; [record] `db/safety.test.mjs:275` | |
| Delete account | Verified | [run] `live.test.ts:348`; [record] journey 05, `db/safety.test.mjs:294` | |
| Backup and restore | Partial | `RECOVERY.md` | Never practised, although the local server is enough for a first try |
| No trackers, no claim of end-to-end encryption | Verified | [run] read: `package.json`; `app/settings/privacy.tsx`, `site/index.html` say it plainly | |
| Block, report, disconnect, manage privacy | Verified | [record] `db/people.test.mjs`, `safety.test.mjs`; journey 06 | |
| Contact support | Built, not verified | `app/help.tsx:74-78` | Needs the owner's address in the build |
| Letter hidden in the app switcher | Missing | `SECURITY.md` "not checked"; nothing in the code | Not asked for in the brief, but fits "sensitive personal information" |

## 22. Age and child safety

| Requirement | Status | Evidence | What is missing |
|---|---|---|---|
| Official rules checked | Built, not verified | `CHILD_SAFETY.md` with sources | A lawyer has not read it |
| Under 12: no account, kind words | Verified | [run] `age.test.tsx:22`, `device.test.ts:319`; [record] `db/account.test.mjs:46` | |
| 12: parent sets it up after consent | Verified | [run] `live.test.ts:268`, `guardian.test.tsx:41`; [record] `db/family.test.mjs:12` | |
| 12: real consent provider | Blocked externally | Signed webhook built: [run] `consent-webhook.test.ts` | Contract with a provider, and a lawyer |
| 12: test consent refused in production | Verified | [record] `db/family.test.mjs:157` | |
| 12: parent approves each person | Verified | [record] `db/family.test.mjs:64,105` | |
| 12: not findable, no invitations of their own | Verified | [run] `people.test.tsx:35`; [record] `db/account.test.mjs:64` | |
| 12: parent pauses sending | Verified | [run] `write.test.tsx:103`; [record] `db/family.test.mjs:116` | |
| 12: take back permission, export, delete, release | Verified | [run] `live.test.ts:268-330`, `release.test.tsx`; [record] `db/family.test.mjs:130-268` | |
| 12: safety lessons | Built, not verified | `features/start/SafetyPoints.tsx`, `first-steps.tsx:21` | |
| 12: child reports without the parent | Verified | [record] `db/family.test.mjs:130` | |
| 12: warned before control ends at 13 | Missing | `CHILD_SAFETY.md:104` says so | Nothing in the app tells the child |
| 13 to 17: no Note ID, invitation only | Verified | [run] `people.test.tsx:48`; [record] `db/account.test.mjs:64` | |
| 13 to 17: told when someone is an adult, asked first | Verified | [run] `invite.test.tsx:41`, `people.test.tsx:56`; [record] `db/security.test.mjs:743` | |
| 13 to 17: guardian limits "when appropriate" | Missing | No guardian functions above 12 | The brief leaves room; nobody wrote down the choice |
| 18 and older: mutual acceptance | Verified | [record] `db/people.test.mjs:141` | |
| Birth date hardly kept | Verified | [record] `db/account.test.mjs:25`; DECISIONS 9 | |
| Store age signals | Verified | [run] `device.test.ts:48-81`, `runtime.test.ts:242` | Tried with made-up signals; real ones need store accounts |

## 23. Moderation

| Requirement | Status | Evidence | What is missing |
|---|---|---|---|
| Guidelines, terms | Built, not verified | `site/guidelines.html`, `site/terms.html` | Legal review |
| Reports with status | Verified | [record] `db/safety.test.mjs:19-41`; `app/settings/reports.tsx` | |
| Word filter | Verified | [record] `db/letters.test.mjs:46` | English only |
| Moderator tool, only the reported letter, every step logged | Verified | [record] `db/safety.test.mjs:19,69` | The command-line tool itself was not run |
| Urgent reports, legal hold | Verified | [record] `db/safety.test.mjs:55,343` | The alert was never delivered to a real address |
| Appeals | Verified | [record] `db/safety.test.mjs:118,178` | |
| Duties before launch | Blocked externally | `MODERATION.md:81` | People, and registration with NCMEC |

## 24. Settings

| Requirement | Status | Evidence | What is missing |
|---|---|---|---|
| Name, avatar | Built, not verified | `account.tsx:55-61`; server: [record] `db/account.test.mjs:84` | |
| Note ID: copy, share, replace, switch off | Built, not verified | `NoteIdSection.tsx` | |
| Email | Partial | Shown, `account.tsx:67` | Can't be changed. The server side works and asks both mailboxes: [record] `db/security.test.mjs:140` |
| Recovery | Built, not verified | Words in `account.tsx:73` | |
| Devices: see, sign out one or all | Verified | [record] `db/account.test.mjs:110`; `devices.tsx` | |
| Sign out, says what would be lost | Verified | [run] `screens/settings/data.test.tsx:73` | |
| Delete account | Verified | [run] `data.test.tsx:19`; [record] journey 05 | |
| Light, dark, system | Built, not verified | `appearance.tsx:15`; [record] both photographed | |
| Paper, envelope, stamp, seal | Built, not verified | `app/personalize.tsx:53-62` | |
| Animations, vibration, celebrations | Built, not verified | `appearance.tsx:28-37` | |
| Who can reach you | Built, not verified | `settings/privacy.tsx:16-45` | |
| Invitations | Built, not verified | Leads to People, `privacy.tsx:40` | |
| Blocked people | Built, not verified | `settings/blocked.tsx` | |
| Privacy policy, terms, guidelines | Built, not verified | `parts.tsx` `SiteRow`: web pages | Without a website address the row only says so. A pilot build needs the pages hosted, or inside the app |
| Export, delete | Verified | [run] `live.test.ts:348` | |
| Reminder and time | Verified | [record] journey 07 | |
| Notifications: single people | Missing | `settings/notifications.tsx` has nothing about people | "Quiet" is only on the person's page |
| Text size | Built, not verified | Follows the phone, `settings/accessibility.tsx:30` | |
| Reduce motion | Built, not verified | `accessibility.tsx:23` | |
| Contrast | Built, not verified | Explained, `accessibility.tsx:44`; colours measured, see 16 | |
| Family: guardians, people, sending, permission, child account | Verified | [run] `pairing.test.tsx`, `release.test.tsx`, `data.test.tsx:41`; `app/family/` | |
| Help, questions, report a problem, version | Built, not verified | `app/help.tsx`, `features/help/AppVersion.tsx` | |

## 25. Accessibility

| Requirement | Status | Evidence | What is missing |
|---|---|---|---|
| Names for screen readers | Verified | [run] the screen tests find controls by them | Only for the screens with tests |
| Order of focus, listening to it | Built, not verified | – | Nobody has listened to TalkBack or VoiceOver. TalkBack works on a virtual phone |
| Touch size 48 | Built, not verified | `tokens.ts:15` | |
| Text to 200% | Verified | [run] `domain/typography.test.ts:22`; [record] photographed | Large titles stop growing at 1.5 to 1.8 times, tab names at 1.1 |
| Strong contrast on every paper | Verified | [run] calculated, see 16 | |
| Not by colour alone | Built, not verified | Ticks and words, `Pickers.tsx`, `LetterCard.tsx` | |
| Errors read out | Built, not verified | `ui/components/Field.tsx` | |
| External keyboard | Built, not verified | Focus ring in `Tap.tsx` | |
| Slow connection | Built, not verified | [run] logic only, `runtime.test.ts:135` | |
| Long names, long notes | Built, not verified | – | No record of either |
| iPhone | Built, not verified | `.github/workflows/ios.yml` builds and opens it in a simulator | I didn't see its result; the app was never used on iOS |

## 26. Visual review

| Requirement | Status | Evidence | What is missing |
|---|---|---|---|
| Running app looked at, one refinement round | Verified | [record] `AGENT_REVIEWS.md`, "Visual refinement" | |
| Every primary screen | Partial | `.maestro/extra/tour.yaml` | "Main screens" only; no gallery is kept in the repository |
| Dead links, idle controls | Verified | [run] read: every row in settings and help leads somewhere or says why not | |

## 27. Required tests

| Requirement | Status | Evidence | What is missing |
|---|---|---|---|
| 1 Partners | Partial | [record] journeys 02 and 06 | Favourite, archive, then find by search is no journey |
| 2 Question | Partial | [record] journey 03; [run] `live.test.ts:165` | "Keep for later", an answer drafted offline, and the asker reading it |
| 3 Parent and child | Partial | [run] `live.test.ts:268`, without screens | No journey on a phone |
| 4 Friends and a stamp | Partial | [run] `live.test.ts:165` | The stamp in the book on the screen |
| 5 New device | Partial | [run] `two-devices.test.ts:22`, `sync.test.ts:16` | No single test signs in on an empty phone and checks letters, search and stamps together |
| 6 Offline and once | Verified | [run] `outbox.test.ts:50-88`; [record] journey 04, `db/concurrency.test.mjs:15` | |
| 7 Blocking | Verified | [record] journey 06, `db/people.test.mjs:181`; [run] `outbox.test.ts:138` | |
| 8 Deletion | Verified | [record] journey 05, `db/safety.test.mjs:294`; [run] `live.test.ts:348`, `sync.test.ts:57` | |
| Wrong or old sign-in codes | Partial | [run] a wrong code is refused by the real server, `live.test.ts:204` | A code older than 10 minutes is not tried |
| Expired sessions | Verified | [record] `db/access.test.mjs:116`; [run] `runtime.test.ts:156-164` | |
| Same account twice | Built, not verified | `0300:203`, `profile_exists` | |
| Bad or old invitations | Verified | [record] `db/people.test.mjs:83` | |
| Two devices, two answers | Verified | [run] `two-devices.test.ts:22-48`; [record] `db/concurrency.test.mjs:34` | |
| Double tap | Verified | [run] `write.test.tsx:41`, `letter.test.tsx:72` | |
| Broken transactions, migration recovery | Verified | [run] `sync.test.ts:130-141` | |
| Midnight | Verified | [record] `db/letters.test.mjs:179` | |
| Direct calls, policies, isolation | Verified | [record] `db/access.test.mjs` | |
| False consent | Verified | [record] `db/family.test.mjs:157,205`; [run] `consent-webhook.test.ts:12` | |
| Failed sync | Verified | [run] `sync.test.ts:40` | |
| 10,000 letters | Verified | [run] `search.test.ts:129`; [record] `db/performance.test.mjs:28` | |
| Settings switches | Missing | `tests/screens/settings` covers deletion, sign-out, family | Theme, animations, vibration, celebrations, Note ID switch, personalise |

## 28 and 29. Code review and CI

| Requirement | Status | Evidence | What is missing |
|---|---|---|---|
| Independent code clean-up | Verified | [record] `AGENT_REVIEWS.md`; [run] tests and lint pass after it | |
| One source for limits, colours, errors, routes | Verified | [record] `db/parity.test.mjs`; `domain/`, `ui/theme/`, `ui/routes.ts` | |
| CI: install, types, lint, tests, config, bundles, database, secret scan | Built, not verified | `.github/workflows/ci.yml:26-62` | I couldn't look at the runs from here |

## 30. Release

| Requirement | Status | Evidence | What is missing |
|---|---|---|---|
| Names, ids, versions, three build kinds | Built, not verified | `app.config.ts`, `eas.json` | |
| Installable Android build | Verified | [record] QA_RESULTS, `npm run build:android:test` | |
| Android App Bundle | Verified | [record] test variant builds | |
| Signed bundle | Blocked externally | `RELEASE.md` | Expo and Google accounts |
| iPhone simulator build | Built, not verified | `.github/workflows/ios.yml` | See 25 |
| Signed iPhone build, TestFlight | Blocked externally | `RELEASE.md:24-29` | Apple developer account |
| iPhone pictures | Partial | `STORE_LISTING.md:103` waits for "the first iPhone build" | The simulator can take them; no Apple account is needed for that |
| Texts, keywords, release notes, walkthrough, privacy and rating drafts | Built, not verified | `STORE_LISTING.md` | |
| Android pictures from the real app | Verified | [run] six files in `assets/store/android`, made by `.maestro/extra/store*.yaml` | |
| Six public pages | Partial | `site/`: privacy, terms, guidelines, support, delete-account, child-safety | 11 kinds of facts only the owner has (`site/README.md`), a lawyer, a host |

## 31 to 33. Costs, documents, progress

| Requirement | Status | Evidence | What is missing |
|---|---|---|---|
| Costs for 100 to 100,000 people, all items | Built, not verified | `OPERATING_COSTS.md` | I didn't check the prices |
| All 20 documents | Verified | [run] all exist | |
| README topics | Partial | `README.md` | "How to resume unfinished work" is only a link |
| PROGRESS topics | Partial | `PROGRESS.md` | No assignments or latest commit. The iPhone line waits for an Apple account, which the simulator doesn't need |
| Decisions | Partial | `DECISIONS.md`, 18 entries | See below |

## Changed from the brief without a line in DECISIONS.md

| Change | Sound? |
|---|---|
| Archive transition left out | No. Build it |
| Address can't be changed in the app, while `RECOVERY.md` tells people to | No. Build it |
| "Notification preferences" for a person became "Quiet" on Home; none under Notifications | The idea is sound. Add the link and write it down |
| No guardian features from 13 to 17 | Reasonable, but it needs a written reason |
| Hand-written database types | Acceptable: functions return JSON, for which generated types say little. Write it down, or test the shape of replies |
| `collection` only in a comment | No. Add it or remove the promise |
| Archive shows every letter; archiving is called "Put away" | Yes. Write it down |
| Sealed letters are found by name only | Yes. Write it down |
| Reminder text | Yes: the example would claim that a letter waits |
| Drafts save by themselves, no button | Yes |
| Prompts for questions only | Acceptable |
| Fixed periods instead of dates | Acceptable; own dates are a small addition |
| Characters counted as code points | Acceptable: phone and server agree exactly. Write it down |
| Questions also stand on Home | Yes |
| Invitation link without a web address | Only until there is a domain |
| Moderation from the command line | Yes: the brief allows a workflow |
| Opening takes 1.7 s, sealing 3 s | Yes: short steps, one tap ends them (`DESIGN_SYSTEM.md`) |
