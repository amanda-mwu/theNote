# Requirements matrix

An independent comparison of the app with the owner's brief, made on 2026-12-23. Section numbers are those of the brief. On 2026-12-24 the project brought
it up to date with the owner's later decisions: questions apart from notes, an Archive that opens on what was put away, stamps that nobody collects.
Line numbers are those of the present code.

| Status | Means |
|---|---|
| Verified | A check that can fail covers it, or reading or looking is enough to settle it; then the row says "read", "counted" or "looked at" |
| Built, not verified | In the code, which was read. No check covers it, or nobody has looked at it on a phone since |
| Partial | Some of it is missing or was simplified |
| Missing | Not there |
| Blocked externally | Needs the named account, money, lawyer or hardware |
| Deferred by decision | Left out on purpose; the place that says so is named |

| Evidence | Whose |
|---|---|
| **[run]** | The auditor ("I") ran it, read it or looked at it on 2026-12-23, on the code of that day |
| **[record]** | The check exists; the auditor took its result from the project's own run of the same code |
| **[project]** | Written by the project on 2026-12-24. An auditor checked the rows that existed that day, and what did not stand is corrected here. The rows about notes, questions, the Archive, stamps and the app switcher came later; a separate reviewer checked answers, stamps and the app switcher's cover and found no defect ([AGENT_REVIEWS.md](AGENT_REVIEWS.md)) |

What the auditor ran: the app tests (576 at that time, none skipped) and `npm audit`. Not run by the auditor: typecheck, lint, live, database and script tests, configuration
and the phone journeys. The results of the present code are in [QA_RESULTS.md](QA_RESULTS.md).
Paths without a folder are in `src/`; `db/`, `data/`, `screens/`, `domain/` followed by `.test` are in `tests/`. `0500:54` means
`supabase/migrations/20261223000500_…sql`, line 54. "journey 03" means `.maestro/03-…yaml`.

## Open items

All 27 rows that are not Verified; 4 of them are left out on purpose. The number is the section below, where the evidence stands. "Us" means engineering
work that needs nobody else. Pilot: two invited adults with Android phones and a computer at home.

| Requirement | Status | Depends on | Private pilot | Public release | Owner decides |
|---|---|---|---|---|---|
| Privacy policy, terms, guidelines (24) | Built, not verified | The owner's facts and a lawyer. In the pilot app all three were seen open on Android 16 [project] | Two adults can read them | Blocks: needs hosted pages | – |
| Invitation link (11) | Partial | A domain. The web page is built [project] | None: the code is enough | Harder to invite people | Domain, later |
| Favourite (17) | Built, not verified | A real phone: the movement is seen on a virtual one [project] | None | Feel only | – |
| Button feedback (17) | Built, not verified | A look at it on a phone; so far only a test covers the movement [project] | None | Feel only | – |
| Loading (17) | Built, not verified | The same [project] | None | Feel only | – |
| Letter hidden in the app switcher (21) | Partial | Real phones, and Android 7.1, 8.1 and 12. On virtual phones the kept picture is blank; Android 10 shows the page while the finger is down [project]. iPhone: kept picture blank for one page, dark theme, on one simulator [project]; a real one | Small: only somebody at the unlocked phone | The same | Lowest Android version (DECISIONS 45) |
| Costs for 100 to 100,000 people, all items (31) | Built, not verified | Real use: how much people write is assumed. Prices were read at the source, what is required and what is only recommended stands apart [project] | None: $0 at home | Budget | Any paid plan |
| Recovery when the mailbox is lost (10) | Partial | Nothing: the owner decided against recovery by hand (DECISIONS 37) [project] | None at home: the codes stay on the computer | Whoever has neither mailbox nor a working recovery code loses the account | – |
| iPhone (25) | Built, not verified | A real iPhone. The simulator with a test server is done [project] | iPhones can't take part | Blocks iPhone | Mac minutes on GitHub; Apple account |
| iPhone icons (7) | Built, not verified | Us: the simulator's home screen | None | Looks only | – |
| External keyboard (25) | Built, not verified | Us: writing, sealing, sending and opening a letter by keys alone was reported, but no record was kept; repeat it [project] | Only for people who use one | Accessibility | – |
| Order of focus, listening to it (25) | Built, not verified | A person who listens to TalkBack; VoiceOver needs an iPhone | Only for people who use one | Accessibility | Who listens |
| Slower phones (17) | Built, not verified | A real, older phone | The two phones will show it | Feel on cheap phones | – |
| Mailbox on the home screen (18), not in the brief | Partial | Real phones, the Android versions between 7 and 16, iOS other than 26.4 [project]. The iPhone's own looks with the app closed: seen in the simulator, with a shortened interval | For the pilot none; before a public release four, see [KNOWN_LIMITATIONS.md](KNOWN_LIMITATIONS.md#what-blocks-a-release) | Can be late: Android and iOS decide when a look runs | None for the pilot: merged on 2026-12-30 |
| Encryption on the way (21) | Blocked externally | A hosted server | None: the pilot is encrypted since the third round [project] | Blocks | When to open a hosted server |
| Signed bundle (30) | Blocked externally | Expo and Google accounts | None: the pilot app has its own key | Blocks Google Play | Accounts, final app id |
| Signed iPhone build, TestFlight (30) | Blocked externally | Apple developer account, paid | No iPhone in the pilot | Blocks iPhone | Account, yearly fee |
| Official rules checked (22) | Built, not verified | A lawyer | None: invited adults only | Blocks | Lawyer |
| Guidelines, terms (23) | Built, not verified | A lawyer | None: two people who know each other | Blocks | Lawyer |
| Six public pages (30) | Partial | Owner's facts, a lawyer, a host | Small: gaps are marked | Blocks | Name, address, contacts |
| Texts, keywords, release notes, walkthrough, privacy and rating drafts (30) | Built, not verified | Owner's and a lawyer's reading | None | Blocks the stores | Approve the texts |
| Duties before launch (23) | Blocked externally | People; registration with NCMEC | None: nobody watches reports, the guide says so | Blocks | Moderator, second person, contact |
| 12: real consent provider (22) | Blocked externally | Contract with a provider, a lawyer | None: age 12 is closed | Blocks age 12 only | Whether and when to open age 12 |
| Full-text search (6) | Deferred by decision | Nothing: another way was chosen (DECISIONS 12) | None | None at the sizes measured | – |
| Ready for paid collections without rebuilding (16) | Deferred by decision | Nothing: DECISIONS 25 | None | Work when something is sold | Whether to sell anything |
| Generated database types (20) | Deferred by decision | Nothing: DECISIONS 21 | None | None | – |
| 13 to 17: guardian limits "when appropriate" (22) | Deferred by decision | Nothing: DECISIONS 20 | None: adults only | A lawyer may ask for them | – |

## 6. Architecture

| Requirement | Status | Evidence | What is missing |
|---|---|---|---|
| Expo, React Native, Expo Router, one package manager | Verified | [record] typecheck and lint clean; [run] read: `package.json`, one `package-lock.json` | |
| TypeScript strict | Verified | [record] `npm run typecheck`; [run] read: `tsconfig.json` | |
| Supabase, Postgres, email-code sign-in | Verified | [record] `data/live.test.ts:167-564` | |
| Row-level security, server functions | Verified | [record] `db/access.test.mjs:47,60,164`; `0200:652` | |
| Encrypted SQLite, system key store | Verified | [run] `data/device.test.ts:91-203`; [record] file read on a virtual phone | iPhone not checked |
| Full-text search | Deferred by decision | `app.config.ts:157` has FTS off; DECISIONS 12: scan of normalised text | |
| State split: server, stored, screen | Verified | [run] read: `data/scope.ts` (server copy), SQLite (kept), `state/runtime.ts` and hooks (screen) | |
| Animations on the native thread, own vector art | Verified | [run] read: every animation in `src` uses Reanimated, none the older `Animated`; `art/*.tsx` | How smooth it is: see 17 |
| Local, staging and production settings | Verified | [run] `data/device.test.ts:572-589`; `eas.json:5-25` ("preview" is staging) | A staging server needs an account |
| `.env.example`, no server key in the app | Verified | [run] `data/device.test.ts:589` refuses secret keys | |

## 7 and 8. Look and brand

| Requirement | Status | Evidence | What is missing |
|---|---|---|---|
| Eight palette colours exactly as given | Verified | [run] read against the brief: `ui/theme/palette.ts:2-11` | |
| Complete dark palette | Verified | [run] every text, outline and paper measured in both, `domain/contrast.test.ts:27-59`; `screens/settings/switches.test.tsx:102` | |
| Serif headings, sans body, handwriting sparingly | Verified | [run] looked at pictures of the running app; Fraunces, Nunito Sans, Caveat (open licences), `ui/theme/typography.ts` | |
| Spacing, corners, shadows as tokens | Verified | [run] read: `ui/theme/tokens.ts:1-45` | |
| App icon: folded envelope, diagonal fold, flower seal | Verified | [run] looked at `assets/images/icon.png`: envelope, diagonal fold, flower | Looked at as a file, not on a home screen |
| Android adaptive and one-colour icon | Verified | `assets/images/adaptive-*.png`; [run] looked at the coloured one; [project] both seen on Android 16, the second with themed icons on | |
| iPhone icons | Built, not verified | `assets/images/icon*.png` | Never seen on an iPhone |
| Splash, light and dark | Verified | [run] looked at both files, and at pictures of the app starting on a virtual phone, light and dark | iPhone not checked |
| Brand mark | Verified | `art/BrandMark.tsx`, while the app opens and on the cover; [project] photographed on Android 16 while the app opens | |
| Empty-state illustrations | Verified | [run] looked at pictures of the running app: mailbox, owl, cat, fox, parent and child; `art/Illustration.tsx` | |
| Envelopes, stamps, seals, paper details, navigation icons | Verified | [run] looked at pictures of the running app, light and dark; `art/EnvelopeParts.tsx`, `StampArt.tsx`, `SealArt.tsx`, `StationeryArt.tsx`, `Icon.tsx` | |
| Store graphics | Verified | [run] looked at `assets/store/feature-graphic.png`; the Android pictures: see 30 | |
| No placeholders, emoji icons or foreign artwork | Verified | [run] search of `src`, `site`, `scripts`: no TODO, lorem or "coming soon" in the app | Marked gaps in `site/` wait for the owner |
| Taglines | Verified | [run] `app/(start)/welcome.tsx:86`, `screens/start/arriving.test.tsx:48`; `site/index.html`, `STORE_LISTING.md` | |

## 9. Navigation

| Requirement | Status | Evidence | What is missing |
|---|---|---|---|
| Notes (called Home in the brief), Questions, Archive, People | Verified | [project] `app/(tabs)/_layout.tsx:14-17`; every letter is on the page it belongs to, `screens/letters/places.test.tsx:199`; [record] journeys 02, 03, 06 | |
| Prominent Write button | Verified | [record] journey 02; `app/(tabs)/_layout.tsx:85` | |
| Way to profile, settings, personalisation, privacy, help | Verified | [run] every row is tapped and leads to a page that exists, `screens/settings/pages.test.tsx:132`; [record] journeys 07, 10 | |
| Android back | Verified | [record] journey 03; `ui/useHardwareBack.ts` | |
| Keyboard and safe areas | Verified | [record] looked at on small and large screens and sideways, `.maestro/extra/shapes.yaml`; `ui/components/Screen.tsx:36` | iPhone not checked |
| Small phones, 200% text | Verified | [record] photographed; [run] `domain/typography.test.ts:22` | |
| Large phones, tablets, rotation | Verified | [record] looked at: tablet upright and sideways, phone sideways, `.maestro/extra/shapes.yaml`; turning while a letter opens, `disturbed.yaml` | Pretended sizes on one virtual phone |

## 10. First start and sign-in

| Requirement | Status | Evidence | What is missing |
|---|---|---|---|
| Three intro pages with the given words | Verified | [run] `screens/start/arriving.test.tsx:48` turns the pages; words read against the brief, `welcome.tsx:15-19`; [record] journey 01 | |
| Skip | Verified | [record] journey 01; `welcome.tsx:74` | |
| Create account, sign in, code, stay signed in | Verified | [record] journey 01; [run] `data/device.test.ts:232-315`, `runtime.test.ts:20-49` | |
| Never tells whether an address has an account | Verified | [record] `data/live.test.ts:293` | The sign-in service itself can be probed (SECURITY, finding 7) |
| Account recovery with a code | Verified | [run] a new sign-in brings everything back, `data/sync.test.ts:16` | |
| Recovery when the mailbox is lost | Partial | The address can be changed in time, with a code from both mailboxes: `app/settings/email.tsx`; [run] `screens/settings/email.test.tsx:29-69`, `data/device.test.ts:323`; [record] `data/live.test.ts:447`. [project] A recovery code works from 7 days after it was made: `db/recovery.test.mjs` | Whoever has neither mailbox nor a working code can't get back in. Decided so by the owner: support gives no account back by hand (DECISIONS 37) |
| Sign out | Verified | [run] `data/runtime.test.ts:121-156` | |
| Terms, also after a change | Verified | [record] `data/live.test.ts:322`; `app/(start)/terms.tsx`; `screens/shared/doors.test.tsx` | |
| Privacy policy before joining | Verified | `app/(start)/profile.tsx:138-146`: the links are always there; [project] policy, terms and guidelines opened in the pilot app on Android 16 | They open only when the build has a website address. The pilot serves the pages itself |
| Neutral age question before the address | Verified | [run] `screens/start/age.test.tsx:19-39`; [record] journey 01 | |
| No notification or contacts request | Verified | [record] journeys 01, 07; permission list in QA_RESULTS | |
| Name, avatar, favourite paper | Verified | [record] journey 01; `profile.tsx:119-135` | |
| Add someone, practise or look around | Verified | [record] journeys 01 and 06; [run] the practice letter, `screens/letters/first-letter.test.tsx:20,33`; `app/(start)/first-steps.tsx` | The practice letter has no journey |
| Practice that can't send | Verified | [run] `data/device.test.ts:612-619` | |

## 11. IDs and connections

| Requirement | Status | Evidence | What is missing |
|---|---|---|---|
| Internal id never shown as public id | Verified | [record] `db/account.test.mjs:25` | |
| Note ID: short, random, unique, can be replaced | Verified | [record] `db/account.test.mjs:83`, `parity.test.mjs:54`; `features/settings/NoteIdSection.tsx` | |
| Exact lookup, adults only | Verified | [record] `db/people.test.mjs:14,63`; DECISIONS 7 | |
| No directory, no enumeration, limits | Verified | [record] `db/people.test.mjs:14,63,118`, `promise.test.mjs:199` | |
| One-time invitation code | Verified | [record] `db/people.test.mjs:83`, `concurrency.test.mjs:82` | |
| Invitation link | Partial | [record] journey 06; [run] the shared text begins with the code and works without the link, `screens/people/together.test.tsx:38-64`; DECISIONS 24 | Only `thenote://`. [project] The page for a web link is built, `site/invite.html`; it needs a domain |
| QR code (first brief) | Verified | [run] read back from what is drawn, without the library that made it, `screens/people/qr.test.tsx:76` | No real camera has scanned it |
| Both accept | Verified | [record] `db/people.test.mjs:141`; journey 06 | |
| Pending list, take back, decline | Verified | [record] `db/people.test.mjs:49,74` | |
| Remove, block, unblock | Verified | [record] `db/people.test.mjs:181`; journey 06 | |
| Report a person, also from a request | Verified | [record] `db/people.test.mjs:229` | |
| Address never shown in a search | Verified | [record] `db/people.test.mjs:14` | |
| Labels: Partner, Friend, Best friend, Parent, Child, Sibling, Family, Someone special, Custom | Verified | [record] `db/people.test.mjs:158`, `parity.test.mjs:21`; `domain/catalog.ts:39-48` | |
| Private nickname | Verified | [run] `data/outbox.test.ts:456`, `screens/people/together.test.tsx:145`; [record] `data/live.test.ts:197` | |
| Paper for that person | Verified | [run] `screens/people/just-for-you.test.tsx:34`; [record] `db/people.test.mjs:158` | |
| Colour for that person | Verified | [run] `screens/people/just-for-you.test.tsx:34`; all can be read, `domain/contrast.test.ts:59` | |
| Favourite person | Verified | [run] `screens/people/just-for-you.test.tsx:34` | |
| Notifications for that person | Verified | As decided (DECISIONS 19): "Quiet". [project] `screens/letters/lists.test.tsx:183`, `screens/letters/places.test.tsx:225`; [run] `screens/people/together.test.tsx:117`, `screens/settings/email.test.tsx:85` | Changes only where their notes stand, that a new answer does not go first, and that there is no dot; the app sends no notification about people |
| Label gives no rights | Verified | [record] `db/people.test.mjs:158`; labels are read by no permission check | |

## 12. Notes (Home in the brief)

| Requirement | Status | Evidence | What is missing |
|---|---|---|---|
| Greeting | Verified | [record] journey 01; `app/(tabs)/index.tsx:23,110` | |
| Received notes as envelopes, notes only | Verified | [project] chosen in the query, before pages are made: `screens/letters/places.test.tsx:199`, `data/search.test.ts:195`; [record] journey 02 | |
| Envelope shows name, date, design, stamp or seal; no text | Verified | [project] on Notes, Questions and Archive, `screens/letters/lists.test.tsx:43` | |
| Sent | Verified | [project] notes only, from Notes: `screens/letters/places.test.tsx:341`; [record] journey 04 opens it; [run] `screens/letters/letter.test.tsx:33` | |
| Drafts | Verified | [run] `screens/letters/lost-words.test.tsx:100`, `kept-words.test.tsx:102` | |
| Filter by person | Verified | [project] `screens/letters/finding.test.tsx:85` | |
| Settings | Verified | [record] journey 07; `app/(tabs)/index.tsx:111` | |
| No loud unread counter | Verified | A still dot without a number, DECISIONS 48: [project] `screens/letters/unopened.test.tsx`. [run] read: the only number is the count of one's own drafts, `app/(tabs)/index.tsx:128` | |
| Empty text, action without people | Verified | [record] journey 01; `app/(tabs)/index.tsx:97-103` | |
| Hundreds of letters | Verified | [record] 10,000 on a virtual phone; [run] `data/hooks.test.tsx:41` | |
| Offline and server error | Verified | [run] banner and page, both reasons, and trying again: `screens/letters/finding.test.tsx:48,67` | |

## 13. Notes

| Requirement | Status | Evidence | What is missing |
|---|---|---|---|
| Choose the person | Verified | [record] journey 02 | |
| Choose paper, envelope, seal | Verified | [project] all three chosen and sent, `screens/letters/choices.test.tsx:25`; [record] `db/letters.test.mjs:15` | |
| Preview | Verified | [project] `screens/letters/choices.test.tsx:25` | |
| Save and edit a draft | Verified | [run] `data/hooks.test.tsx:275`, `screens/letters/write.test.tsx:90` | Saves by itself; there is no "Save draft" button |
| Confirm person and content | Verified | [run] `screens/letters/write.test.tsx:41`; `write.tsx:144` | |
| 1,500 characters | Verified | [run] `domain/domain.test.ts:37`; [record] `db/parity.test.mjs:87`; DECISIONS 23 | Counts code points: a family emoji counts as up to seven |
| Emoji, several lines, other scripts | Verified | [run] `domain/domain.test.ts:42`, `data/search.test.ts:49,54` | |
| Count only near the limit | Verified | [run] `domain/domain.test.ts:71` | |
| An idea never replaces typed words | Verified | [run] `screens/letters/write.test.tsx:106` | |
| Fold, put in envelope, seal, stamp | Verified | [run] every step in its order, `screens/letters/sealing.test.tsx:86` | |
| "Tucked away for …" only after the server accepted | Verified | [run] `write.test.tsx:41-71`, `data/outbox.test.ts:23` | |
| No double sending | Verified | [run] `write.test.tsx:41`, `data/outbox.test.ts:33-80`; [record] `db/concurrency.test.mjs:15` | |
| Envelope opens, paper and text appear | Verified | [run] `screens/letters/letter.test.tsx:50`, `opening.test.tsx:63-131`; [record] journey 02 | |
| Favourite | Verified | [record] journey 08; saving: [run] `data/outbox.test.ts:408-448` | |
| Archive ("Put away") | Verified | [run] `screens/letters/letter.test.tsx:71-89`; [record] journey 08 | |
| Report the letter | Verified | [record] `db/safety.test.mjs:19`; `app/report.tsx` | |
| No reply field; a separate "Write a note of your own" | Verified | [run] read: `app/letter/[id].tsx:181` is the only way on | |
| Sender learns nothing | Verified | [run] `letter.test.tsx:33`; [record] `db/letters.test.mjs:101`, `promise.test.mjs:67` | |

## 14. Questions and answers

| Requirement | Status | Evidence | What is missing |
|---|---|---|---|
| Person, paper, preview, draft, send | Verified | [record] journey 03; [run] `write.test.tsx:98` | |
| 400 characters | Verified | [run] `domain/domain.test.ts:66`; [record] `db/letters.test.mjs:27` | |
| Received, sent, answered lists | Verified | [project] "For you", "Asked", "Answered": `screens/letters/finding.test.tsx:99`; new answers come first under "Answered" as sealed envelopes, each exchange once, also when the question was put away: `screens/letters/places.test.tsx:225,244`; [record] journey 09 | |
| Kept for later | Verified | [project] also for a question that was put away, `screens/letters/places.test.tsx:275`; [record] journey 09, `db/letters.test.mjs:133`; `app/letter/[id].tsx:174` | |
| Drafts | Verified | [project] only drafts of questions, `screens/letters/gentle.test.tsx:91` | |
| Unfinished answer saved privately, continued later | Verified | [record] journey 03; [run] `kept-words.test.tsx:102` | |
| Draft survives a lost question or another phone's answer | Verified | [run] `lost-words.test.tsx:69-82`, `outbox.test.ts:358-375` | |
| Send the answer once | Verified | [run] `letter.test.tsx:125`, `outbox.test.ts:347`; [record] `db/letters.test.mjs:78` | |
| Archive a question | Verified | [run] with "Undo", `screens/letters/finding.test.tsx:179` | |
| "Take all the time you need." | Verified | [run] read: `app/letter/[id].tsx:168` | |
| No waiting time, reminder, or hint for the sender | Verified | [record] `db/promise.test.mjs:67`; [run] `letter.test.tsx:33` | |
| Question and answer stay together, for both | Verified | [record] `data/live.test.ts:185`, journey 09 | |
| Question looks different from answer | Verified | [run] looked at pictures of the running app; `features/letters/LetterText.tsx` | |
| Not a chat: one answer only | Verified | [record] `db/letters.test.mjs:78`, `concurrency.test.mjs:34` | |
| 24 or more prompts in 8 groups, with the 5 examples | Verified | [run] `domain/domain.test.ts:79`; 32 in `domain/prompts.ts` | Notes have 10 beginnings of their own: `screens/letters/gentle.test.tsx:40` |

## 15. Archive and search

| Requirement | Status | Evidence | What is missing |
|---|---|---|---|
| Opens on what was put away; "All correspondence" beside it | Verified | [project] `screens/letters/archive.test.tsx:55,66`, every letter found there: `screens/letters/places.test.tsx:199` | |
| Views: Notes, Questions, Favorites | Verified | [run] `lists.test.tsx:198`, `search.test.ts:172` | In both |
| Filters easy to see on small phones | Verified | [project] the button counts them, each can be taken off, and all choices wrap at 200% text: `screens/letters/archive.test.tsx:78,93` | |
| Filter: person | Verified | [run] `lists.test.tsx:198`, `search.test.ts:172` | |
| Filter: sent, received | Verified | [run] `search.test.ts:172` | |
| Filter: favourites | Verified | [run] `search.test.ts:172` | |
| Filter: answered | Verified | [run] `search.test.ts:172` | |
| Filter: type | Verified | [run] `lists.test.tsx:198` | |
| Filter: date | Verified | [run] own months, `screens/letters/gentle.test.tsx:118-150`; periods, `lists.test.tsx:198` | Months, not single days |
| Searches notes, questions, answers, names, nicknames | Verified | [run] `search.test.ts:75`, `kept-words.test.tsx:124` | A sealed letter is found by name only, so that a word inside can't give it away |
| Case, accents, other scripts, special characters | Verified | [run] `search.test.ts:26-166` | |
| Fast, on the device | Verified | [run] `search.test.ts:245`: 10,000 letters, 8 to 12 ms on this computer; [record] 0.1 s on a virtual phone | No physical phone |
| Highlight | Verified | [run] `data/hooks.test.tsx:23`; bold, underline and colour, `features/letters/Marked.tsx` | |
| Pages | Verified | [run] `search.test.ts:230` | |
| Clear empty result | Verified | [run] `screens/letters/finding.test.tsx:126` | |
| No search history | Verified | [run] read: the words live only in the screen's state, `archive.tsx:29` | |
| Reopen | Verified | [run] `screens/letters/finding.test.tsx:141` | |
| Restore | Verified | [project] `screens/letters/finding.test.tsx:166`; [run] Undo, `letter.test.tsx:89` | |
| Add and remove favourite | Verified | [run] `outbox.test.ts:408-448` | |
| Delete one's own copy, explained | Verified | [run] `letter.test.tsx:100`, `sync.test.ts:69` | |
| Back to the same results | Verified | [run] `screens/letters/finding.test.tsx:141` | |
| Archiving or deleting never changes the other side | Verified | [record] `db/letters.test.mjs:101,124` | |

## 16. Stamps and stationery

| Requirement | Status | Evidence | What is missing |
|---|---|---|---|
| A stamp on every letter, from the app's own twelve designs, chosen by the app to suit the paper | Verified | [project] `domain/domain.test.ts:85,95`, `screens/letters/stamp.test.tsx:38,65`; `domain/stamps.ts` | Replaces collecting (owner, 2026-12-24) |
| It stays with the letter for good, also on older letters; only its identifier is stored | Verified | [project] `screens/letters/stamp.test.tsx:88,108`, `db/letters.test.mjs:168`, `data/integrity.test.ts:166` | A letter taken back before it was sent is a draft again and may get another stamp |
| Nothing is counted, earned, locked or announced | Verified | [project] `db/letters.test.mjs:153,178`, `screens/shared/words.test.ts:17`; the tables are gone: `20261224000100_stamps_are_decoration.sql` | |
| Petals, can be switched off | Verified | [project] around the heart of a favourite, `screens/settings/switches.test.tsx:148-168` | |
| Papers: Meadow, Sunset, Midnight, Sunday Morning, Little Garden, Cloud Nine | Verified | [run] names read, `domain/catalog.ts:5-12`; each measured, `domain/contrast.test.ts:27-42` | Their drawings: see 7 |
| Each: paper colour, envelope colours, accent, detail | Verified | [run] looked at pictures of the running app; `ui/theme/stationery.ts:38-102`; measured, `domain/contrast.test.ts:27-42` | The envelope's shape is chosen apart |
| Each: readable text | Verified | [run] `domain/contrast.test.ts:27-66`, light and dark, envelopes too | |
| No purchases | Verified | [run] read: no store or payment package in `package.json` | |
| Ready for paid collections without rebuilding | Deferred by decision | DECISIONS 25: nothing prepared in code. Plan in `PRODUCT.md`, "Later: paid collections" | |

## 17. Animations

| Requirement | Status | Evidence | What is missing |
|---|---|---|---|
| Envelope opening and letter reveal | Verified | [run] `screens/letters/opening.test.tsx:63-131`; `ui/components/EnvelopeOpening.tsx`, 2.36 s in all | How smooth it is was not measured |
| Folding, seal, stamp | Verified | [run] `screens/letters/sealing.test.tsx:86-126`; 3 s in all | How smooth it is was not measured |
| Favourite | Built, not verified | `Celebrate.tsx:39`; [run] outline or solid, `screens/shared/controls.test.tsx:124`; [project] the movement, `screens/shared/motion.test.tsx`, seen on Android 16 | Nobody has judged its smoothness on a real phone |
| Archive transition | Verified | [run] `screens/letters/letter.test.tsx:89`; [record] journey 08; `ui/components/PutAway.tsx` | The movement itself was read, not looked at |
| Button feedback | Built, not verified | Colour change in `Button.tsx:52`, slight shrink of cards in `LetterCard.tsx`; [project] a test of the movement, `screens/shared/motion.test.tsx` | No kept picture shows it on a phone |
| Loading | Built, not verified | `States.tsx:68`; [run] says "Loading" once, `screens/shared/controls.test.tsx:221`; [project] the movement, `screens/shared/motion.test.tsx` | A test only: nobody has watched it on a phone |
| 200 to 550 ms, skippable | Verified | As decided (DECISIONS 32): the opening takes 2.4 s, the sealing 3. [run] one tap ends them within 550 ms: `opening.test.tsx:110`, `sealing.test.tsx:103` |  |
| Reduced motion, animations off, vibration off | Verified | [run] `screens/settings/switches.test.tsx:128,138`, `opening.test.tsx:123` | |
| Interrupted | Verified | [run] `opening.test.tsx:91-110`, `sealing.test.tsx:116`, `choices.test.tsx:50`; [record] app left while a letter opens, `.maestro/extra/disturbed.yaml` | |
| Slower phones | Built, not verified | – | Never measured on one |

## 18. Notifications

| Requirement | Status | Evidence | What is missing |
|---|---|---|---|
| Off until switched on | Verified | [run] `runtime.test.ts:224`; [record] journey 07 | |
| Daily reminder at a chosen time | Verified | [record] journey 07: scheduled | Nobody has waited for one to appear |
| Nothing private, no pressure, no push | Verified | [run] fixed text in `data/reminders.ts`; DECISIONS 11 | Text differs from the example, which would claim that a letter waits |
| Ends with sign-out, deletion, lost permission | Verified | [run] `runtime.test.ts:91,122` | |
| Mailbox on the home screen, added by the project on 2026-12-26 (DECISIONS 49, 50, 52) | Partial | [project] `data/mailbox.test.ts`, `screens/settings/mailbox.test.tsx`, `screens/shared/mailbox-tap.test.tsx`; tried on virtual phones with Android 16 and 7 and a simulated iPhone with iOS 26.4, [QA_RESULTS.md](QA_RESULTS.md#the-mailbox-on-the-home-screen-2026-12-26). The iPhone's looks with the app closed, `db/mailbox-key.test.mjs` and a simulator: passed, with a shortened interval, [QA_RESULTS.md](QA_RESULTS.md#the-iphones-mailbox-looks-by-itself-2026-12-30) | No real phone, no older Android; the full 4 hours never waited for |

## 19. On the device and between devices

| Requirement | Status | Evidence | What is missing |
|---|---|---|---|
| Letters, answers, drafts, settings, queue kept encrypted | Verified | [run] `device.test.ts:91-173`; [record] files read on a virtual phone | |
| What stays and what follows is written down | Verified | [run] read: `PRIVACY.md`, `RECOVERY.md` | |
| Another device gets everything back | Verified | [run] `two-devices.test.ts:22`, `sync.test.ts:16`; [record] journey 02 (sign-in after another person) | |
| Read, search, write offline | Verified | [run] `runtime.test.ts:27`; [record] journey 04 | |
| Queue goes out later, once, also after a crash | Verified | [run] `outbox.test.ts:33-97`; [record] journey 04 | |
| States: draft, waiting, sent, failed, needs attention | Verified | [run] `outbox.test.ts:114-161`, `unsent.test.tsx:35-77` | Failed and "needs a look" are one state with a reason |
| No duplicates, limited retries, conflicts | Verified | [run] `outbox.test.ts:107-137,358` | |
| Pages saved whole, only changes, deletions stay | Verified | [run] `sync.test.ts:16-84` | |
| Permission checked again when sending | Verified | [run] `outbox.test.ts:137`; [record] `data/live.test.ts:282`, `db/promise.test.mjs:136` | |
| Two accounts on one phone never mix | Verified | [run] `runtime.test.ts:174-200`, `hooks.test.tsx:256` | |
| Files and keys gone after sign-out | Verified | [run] `runtime.test.ts:122-145`; [record] on a virtual phone | |
| Child: only sends with a live check | Verified | [run] `outbox.test.ts:472-525` | |

## 20. Database

| Requirement | Status | Evidence | What is missing |
|---|---|---|---|
| All listed models, some combined | Verified | [run] counted: 29 tables in `0100`; three for collecting stamps were dropped later; combinations in DECISIONS 3 to 5 | Devices are the sign-in sessions |
| Keys, checks, indexes, transactions, migrations | Verified | [record] `db/performance.test.mjs:48`, CI resets from nothing | |
| Row-level security and policies | Verified | [record] `db/access.test.mjs:47,164` | |
| Safe functions | Verified | [record] `db/access.test.mjs:60-97` | |
| Generated database types | Deferred by decision | DECISIONS 21: written by hand. The shape of replies and arguments is compared with the real server: [record] `data/live.test.ts:564-594` | |
| No access to others' archive, letters, drafts, read state | Verified | [record] `db/access.test.mjs:164-265`, `letters.test.mjs:101`; drafts never leave the phone | |
| No false sender, guardian approval, second answer; blocked can't send | Verified | [record] `db/letters.test.mjs:56,78`, `family.test.mjs:46`, `concurrency.test.mjs:49` | |
| Made-up seed people only | Verified | [record] `db/security.test.mjs:682`; `seed.sql` | |

## 21. Security and privacy

| Requirement | Status | Evidence | What is missing |
|---|---|---|---|
| Least rights, closed by default | Verified | [record] `db/access.test.mjs:35-97` | |
| Session expiry and revocation | Verified | [record] `data/live.test.ts:308`, `db/access.test.mjs:104-129` | |
| Safe recovery | Verified | [record] `db/security.test.mjs:49-198` | See "mailbox is lost" in 10 |
| Input checks, limits | Verified | [record] `db/letters.test.mjs:27-45,186`, `concurrency.test.mjs:90` | |
| Encryption on the way | Blocked externally | Production refuses plain http: [run] `device.test.ts:589`. [project] The pilot speaks TLS 1.2 or newer only, with its own authority: [QA_RESULTS.md](QA_RESULTS.md) | Hosted server |
| Errors and logs without private text | Verified | [run] `device.test.ts:627`; [record] phone log read | |
| Dependency review | Verified | [run] `npm audit --omit=dev --audit-level=critical` passes: 24 entries, 2 high, none critical; the same in CI. Reviewed in SECURITY, "Libraries" | High ones don't stop CI |
| Export | Verified | [record] `data/live.test.ts:551`, `db/safety.test.mjs:275` | |
| Delete account | Verified | [record] `data/live.test.ts:551`, journey 05, `db/safety.test.mjs:295` | |
| Backup and restore | Verified | [record] practised with made-up data on the local server; script tests; `RECOVERY.md` | Hosted: not yet. I didn't repeat the exercise |
| No trackers, no claim of end-to-end encryption | Verified | [run] read: `package.json`; `app/settings/privacy.tsx`, `site/index.html` say it plainly | |
| Block, report, disconnect, manage privacy | Verified | [record] `db/people.test.mjs`, `safety.test.mjs`; journey 06 | |
| Contact support | Verified | [run] with and without an address, and without an email app: `screens/settings/pages.test.tsx:183` | The build still needs the owner's address |
| Letter hidden in the app switcher | Partial | `plugins/private-recents.js`, `ui/components/PrivacyCover.tsx`; [project] every part is in place, `tests/pilot/recents.test.ts`, `screens/settings/switches.test.tsx:242` | [project] Seen on nine Android versions from 7 to 16, virtual phones: blank, except on 10 while the finger is down ([QA_RESULTS.md](QA_RESULTS.md#app-switcher-on-android)). iPhone: in the simulator (iOS 26.4) the picture iOS keeps is blank for one page (Write with the keyboard open, dark theme, the typed words scrolled out of view); not seen: words being hidden, a received letter, the light theme, the view while the finger is down, a real iPhone |

## 22. Age and child safety

| Requirement | Status | Evidence | What is missing |
|---|---|---|---|
| Official rules checked | Built, not verified | `CHILD_SAFETY.md` with sources | A lawyer has not read it |
| Under 12: no account, kind words | Verified | [run] `age.test.tsx:22`, `device.test.ts:552`; [record] `db/account.test.mjs:45` | |
| 12: parent sets it up after consent | Verified | [run] `guardian.test.tsx:46`; [record] `data/live.test.ts:357`, `db/family.test.mjs:12`, journey 10 | |
| 12: real consent provider | Blocked externally | Signed webhook built: [run] `consent-webhook.test.ts` | Contract with a provider, and a lawyer |
| 12: test consent refused in production | Verified | [record] `db/family.test.mjs:157` | |
| 12: parent approves each person | Verified | [record] `db/family.test.mjs:64,105` | |
| 12: not findable, no invitations of their own | Verified | [run] `people.test.tsx:35`; [record] `db/account.test.mjs:63` | |
| 12: parent pauses sending | Verified | [run] `write.test.tsx:117`; [record] `db/family.test.mjs:116` | |
| 12: take back permission, export, delete, release | Verified | [run] `screens/settings/release.test.tsx`; [record] `data/live.test.ts:357`, `db/family.test.mjs:130-269` | |
| 12: safety lessons | Verified | [record] journey 10; [run] again before the first letter, `screens/letters/choices.test.tsx:79-101` | |
| 12: child reports without the parent | Verified | [record] `db/family.test.mjs:130` | |
| 12: warned before control ends at 13 | Verified | [run] `screens/settings/email.test.tsx:76`; `app/settings/account.tsx:93-96` | Stands in Account; nothing calls the child there |
| 13 to 17: no Note ID, invitation only | Verified | [run] `people.test.tsx:48`; [record] `db/account.test.mjs:63` | |
| 13 to 17: told when someone is an adult, asked first | Verified | [run] `invite.test.tsx:48`, `people.test.tsx:56`; [record] `db/security.test.mjs:779` | |
| 13 to 17: guardian limits "when appropriate" | Deferred by decision | DECISIONS 20, with the reason | |
| 18 and older: mutual acceptance | Verified | [record] `db/people.test.mjs:141` | |
| Birth date hardly kept | Verified | [record] `db/account.test.mjs:25`; DECISIONS 9 | |
| Store age signals | Verified | [run] `device.test.ts:50-83`, `runtime.test.ts:242` | Tried with made-up signals; real ones need store accounts |

## 23. Moderation

| Requirement | Status | Evidence | What is missing |
|---|---|---|---|
| Guidelines, terms | Built, not verified | `site/guidelines.html`, `site/terms.html` | Legal review |
| Reports with status | Verified | [record] `db/safety.test.mjs:19-41`; `app/settings/reports.tsx` | |
| Word filter | Verified | [record] `db/letters.test.mjs:45` | English only |
| Moderator tool, only the reported letter, every step logged | Verified | [record] `db/safety.test.mjs:19,69` | The command-line tool itself was not run |
| Urgent reports, legal hold | Verified | [record] `db/safety.test.mjs:55,344` | The alert was never delivered to a real address |
| Appeals | Verified | [record] `db/safety.test.mjs:118,178` | |
| Duties before launch | Blocked externally | `MODERATION.md:91` | People, and registration with NCMEC |

## 24. Settings

| Requirement | Status | Evidence | What is missing |
|---|---|---|---|
| Name, avatar | Verified | [run] `screens/settings/pages.test.tsx:48-60` | |
| Note ID: copy, share, replace, switch off | Verified | [run] `screens/settings/pages.test.tsx:68,79`, `switches.test.tsx:171` | |
| Email | Verified | [run] `screens/settings/email.test.tsx:29-69`; [record] `data/live.test.ts:447`, `db/security.test.mjs:173` | |
| Recovery | Verified | [run] read: `app/settings/account.tsx:75-82` | |
| Devices: see, sign out one or all | Verified | [record] `db/account.test.mjs:109`; `devices.tsx` | |
| Sign out, says what would be lost | Verified | [run] `screens/settings/data.test.tsx:85` | |
| Delete account | Verified | [run] `data.test.tsx:20`; [record] journey 05 | |
| Light, dark, system | Verified | [run] `screens/settings/switches.test.tsx:102`; [record] both photographed | |
| Paper, envelope, seal | Verified | [project] all three reach the next letter, `screens/settings/switches.test.tsx:187` | |
| Animations, vibration, celebrations | Verified | [project] `screens/settings/switches.test.tsx:128-168` | |
| Who can reach you | Verified | [run] `screens/settings/switches.test.tsx:171`; `app/settings/privacy.tsx` | |
| Invitations | Verified | [run] with their number, `screens/settings/pages.test.tsx:156` | |
| Blocked people | Verified | [run] `screens/settings/pages.test.tsx:91-106` | |
| Privacy policy, terms, guidelines | Built, not verified | `SiteRow` in `parts.tsx`: web pages | Without a website address the row only says so. The pilot serves the pages itself |
| Export, delete | Verified | [run] deletion, `screens/settings/data.test.tsx:20`; [record] `data/live.test.ts:551` | |
| Reminder and time | Verified | [record] journey 07 | |
| Notifications: single people | Verified | [run] a link to People, `screens/settings/email.test.tsx:85`; `app/settings/notifications.tsx:120-125`; DECISIONS 19 | |
| Text size | Verified | [record] 200% looked at; [run] `domain/typography.test.ts:22`; `app/settings/accessibility.tsx:30` | |
| Reduce motion | Verified | [run] `screens/settings/switches.test.tsx:128`; `app/settings/accessibility.tsx` | |
| Contrast | Verified | [run] `domain/contrast.test.ts:27-66`; explained in `app/settings/accessibility.tsx` | There is no switch for more contrast |
| Family: guardians, people, sending, permission, child account | Verified | [run] `pairing.test.tsx`, `release.test.tsx`, `data.test.tsx:53`; `app/family/` | |
| Help, questions, report a problem, version | Verified | [run] `screens/settings/pages.test.tsx:166-183` | |

## 25. Accessibility

| Requirement | Status | Evidence | What is missing |
|---|---|---|---|
| Names for screen readers | Verified | [run] the screen tests find controls by them | Only for the screens with tests |
| Order of focus, listening to it | Built, not verified | [run] words stay hidden from a screen reader until they can be read, `screens/letters/opening.test.tsx:63,78` | Nobody has listened to TalkBack or VoiceOver. TalkBack works on a virtual phone |
| Touch size 48 | Verified | [run] over 50 controls, at 100% and 200% text, `screens/shared/controls.test.tsx:40` | Shared controls; one drawn by a single page is not measured |
| Text to 200% | Verified | [run] `domain/typography.test.ts:22`; [record] photographed | Large titles stop growing at 1.5 to 1.8 times, tab names at 1.1 |
| Strong contrast on every paper | Verified | [run] `domain/contrast.test.ts:27-66` | |
| Not by colour alone | Verified | [run] `screens/shared/controls.test.tsx:120` | |
| Errors read out | Verified | [run] `screens/shared/controls.test.tsx:141`, `screens/letters/sending.test.tsx:48` | Nobody has listened to it |
| External keyboard | Built, not verified | Focus ring in `Tap.tsx`; [run] looked at pictures: Tab marks "Questions" in the bar clearly, Enter opens it; [project] Escape repaired, `plugins/escape-closes-dialogs.js`, `tests/pilot/escape.test.ts` | No record was kept of a letter written, sealed, sent and opened by keys alone; repeat it |
| Slow connection | Verified | [record] journey 02 at EDGE speed; [run] `data/runtime.test.ts:135` | |
| Long names, long notes | Verified | [record] looked at: a name of 40, a note of 1,500 characters, also at 200% text | |
| iPhone | Built, not verified | `.github/workflows/ios.yml`, `.maestro/ios`; [project] nine journeys with a server and the check of the files passed in the simulator on the final app code (`926f14c`, run 51707913180) | A real iPhone |

## 26. Visual review

| Requirement | Status | Evidence | What is missing |
|---|---|---|---|
| Running app looked at, one refinement round | Verified | [record] `AGENT_REVIEWS.md`, "Visual refinement" | |
| Every primary screen | Verified | [project] `docs/gallery`, light and dark, also the rare ones; 70 screens of the final app code (`926f14c`), all looked at; [run] looked at 32 pictures of an earlier set | |
| Dead links, idle controls | Verified | [run] read: every row in settings and help leads somewhere or says why not | |

## 27. Required tests

| Requirement | Status | Evidence | What is missing |
|---|---|---|---|
| 1 Partners | Verified | [record] journeys 02, 06 and 08 | |
| 2 Question | Verified | [record] journey 09, `data/live.test.ts:185` | |
| 3 Parent and child | Verified | [record] journey 10: permission, joining, the parent's letter, opened and put away by the child, permission taken back; `data/live.test.ts:357`, `db/family.test.mjs:64,130` | |
| 4 Friends (the stamp to earn was dropped by the owner) | Verified | [record] journeys 02 and 08; the assigned stamp: see 16 | |
| 5 New device | Verified | [record] journey 08 (letters and search), `data/live.test.ts:214` (letters, settings); [run] `data/integrity.test.ts:583` | |
| 6 Offline and once | Verified | [run] `outbox.test.ts:49-87`; [record] journey 04, `db/concurrency.test.mjs:15` | |
| 7 Blocking | Verified | [record] journey 06, `db/people.test.mjs:181`; [run] `outbox.test.ts:137` | |
| 8 Deletion | Verified | [record] journey 05, `db/safety.test.mjs:295`, `data/live.test.ts:551`; [run] `sync.test.ts:57` | |
| Wrong or old sign-in codes | Verified | [record] real codes after 9 and 11 minutes, `db/security.test.mjs:156`; a wrong one, `data/live.test.ts:293`; [run] `screens/start/arriving.test.tsx:79` | |
| Expired sessions | Verified | [record] `db/access.test.mjs:116`; [run] `runtime.test.ts:156-164` | |
| Same account twice | Verified | [record] `db/account.test.mjs:38`; `0300:210` | |
| Bad or old invitations | Verified | [record] `db/people.test.mjs:83` | |
| Two devices, two answers | Verified | [run] `two-devices.test.ts:22-73`; [record] `db/concurrency.test.mjs:34` | |
| Double tap | Verified | [run] `write.test.tsx:41`, `letter.test.tsx:125` | |
| Broken transactions, migration recovery | Verified | [run] `sync.test.ts:130-141` | |
| Midnight | Verified | [project] nothing is counted by day any more; days and times are UTC, `db/account.test.mjs:203` | |
| Direct calls, policies, isolation | Verified | [record] `db/access.test.mjs` | |
| False consent | Verified | [record] `db/family.test.mjs:157,205`; [run] `consent-webhook.test.ts:12` | |
| Failed sync | Verified | [run] `sync.test.ts:40` | |
| 10,000 letters | Verified | [run] `search.test.ts:245`; [record] `db/performance.test.mjs:28` | |
| Settings switches | Verified | [project] `screens/settings/switches.test.tsx:102-187` | |

## 28 and 29. Code review and CI

| Requirement | Status | Evidence | What is missing |
|---|---|---|---|
| Independent code clean-up | Verified | [record] `AGENT_REVIEWS.md`, typecheck, lint; [run] app tests pass after it | |
| One source for limits, colours, errors, routes | Verified | [record] `db/parity.test.mjs`; `domain/`, `ui/theme/`, `ui/routes.ts` | |
| CI: install, types, lint, tests, config, bundles, database, secret scan | Verified | `.github/workflows/ci.yml`, also script tests, the pilot server, known weaknesses, and live tests that may not skip; `.github/workflows/repository-scan.yml` on every push and pull request; both checked by `tests/scripts/workflows.test.mjs` | [project] Both passed on `926f14c`: runs 51707913117 and 51707913139 |

## 30. Release

| Requirement | Status | Evidence | What is missing |
|---|---|---|---|
| Names, ids, versions, three build kinds | Verified | [run] `domain/variants.test.ts:19,28`; `eas.json` | The final ids are the owner's choice |
| Installable Android build | Verified | [record] QA_RESULTS, `npm run build:android:test` | |
| Android App Bundle | Verified | [record] test variant builds | |
| Signed bundle | Blocked externally | `RELEASE.md` | Expo and Google accounts |
| iPhone simulator build | Verified | [record] compiled by GitHub unsigned, opened in the simulator of a Mac with an Apple chip | Only for Macs with an Apple chip |
| Signed iPhone build, TestFlight | Blocked externally | `RELEASE.md`, "iPhone" | Apple developer account |
| iPhone pictures | Verified | [project] six in `assets/store/ios`, 1320 × 2868, taken in the simulator on 2026-12-24 (run 51702091715) and looked at: they show the present screens, the Archive as picture 5 | |
| Texts, keywords, release notes, walkthrough, privacy and rating drafts | Built, not verified | `STORE_LISTING.md` | |
| Android pictures from the real app | Verified | [project] six files in `assets/store/android`, made by `.maestro/extra/store*.yaml` from the final app code (`926f14c`); all looked at | |
| Six public pages | Partial | `site/`: privacy, terms, guidelines, support, delete-account, child-safety | 11 kinds of facts only the owner has (`site/README.md`), a lawyer, a host |

## 31 to 33. Costs, documents, progress

| Requirement | Status | Evidence | What is missing |
|---|---|---|---|
| Costs for 100 to 100,000 people, all items | Built, not verified | `OPERATING_COSTS.md`: what is required, recommended and optional; [project] prices read on the vendors' own pages on 2026-12-23 | I didn't check the prices. The use is assumed |
| All 20 documents | Verified | [run] all exist | |
| README topics | Verified | [run] read: `README.md`, "Go on with the work" | |
| PROGRESS topics | Verified | [run] read: state, phases, open work and who has it | |
| Decisions | Verified | [run] read: `DECISIONS.md` | |

## Changed from the brief

Every change now has a line in [DECISIONS.md](DECISIONS.md) or was undone.

| Change | Where |
|---|---|
| Archive transition left out; address can't be changed in the app | Both built |
| "Quiet" instead of notification preferences for a person | 19 |
| No guardian features from 13 to 17 | 20 |
| Hand-written database types | 21 |
| Archive opens on what was put away, with all correspondence beside it; sealed letters found by name only | 22 |
| Characters counted as code points | 23 |
| Invitation link without a web address | 24 |
| No field for paid collections | 25 |
| Reminder text; drafts save by themselves | 26 |
| No recovery by hand for a lost mailbox | 37 |
| Stamps are assigned, not collected | 43 |
| Home is called Notes and holds notes only; questions and answers have their own page | 30 |
| Moderation from the command line | 31 |
| Mailbox on the home screen, not in the brief | 49, 50, 52 |
| Opening takes 2.4 s, sealing 3 s | 32 |
| Prompts for questions only; fixed periods instead of dates | Notes have their own beginnings; one's own months can be chosen |
