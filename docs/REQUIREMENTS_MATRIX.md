# Requirements matrix

An independent comparison of the app with the owner's original brief, made 2026-12-23 on commit `8c54e57`
and brought up to date the same day, last on `d642cc3` (later: only the rows named below). Section numbers are those of the brief.

| Status | Means |
|---|---|
| Verified | A check that can fail covers it, or reading or looking is enough to settle it; then the row says "read", "counted" or "looked at". **[run]**: I ran it, read it or looked at it on this commit. **[record]**: the check exists, but I didn't run it. Its result comes from the project's own run of the same code that day, or from [QA_RESULTS.md](QA_RESULTS.md) |
| Built, not verified | In the code, which I read. No check covers it, or nobody has looked at it on a phone since |
| Partial | Some of it is missing or was simplified |
| Missing | Not there |
| Blocked externally | Needs the named account, money, lawyer or hardware |
| Deferred by decision | Left out on purpose; the place that says so is named |

Seven rows were changed after that by the project itself. I checked them on `1a858ce` against their pictures and logs: five stand, "app switcher" and
"external keyboard" went back to open. No tests were run again for this.

**2026-12-24:** the project itself brought 12 requirements up to date, marked **[project]**. The auditor has not checked those.

What I ran: the app tests (576 passed, 0 skipped, no server); `npm audit` on `a97e699`, the libraries are the same. "Pictures of the running app"
are those of the gallery, taken shortly before this commit; I looked at 32 of 118.
What I didn't run, with the results the project gives: typecheck and lint (clean), live tests (16 of 16), database tests (215 of 215), script tests
(12 of 12), configuration (20 of 20). Phone journeys 01 to 10 passed on the build before the last six small changes to screens; the repeat on the final build
passed later. "journey 03" means `.maestro/03-…yaml`. Of the rows that were Verified before the first update, about ten were checked again,
and all line numbers.
Paths without a folder are in `src/`; `db/`, `data/`, `screens/`, `domain/` followed by `.test` are in `tests/`. `0500:54` means
`supabase/migrations/20261223000500_…sql`, line 54.

## Open items

All 29 rows that are not Verified; 4 of them are left out on purpose. The number is the section below, where the evidence stands. "Us" means engineering
work that needs nobody else. Pilot: two invited adults with Android phones and a computer at home.

| Requirement | Status | Depends on | Private pilot | Public release | Owner decides |
|---|---|---|---|---|---|
| Android adaptive and one-colour icon (7) | Built, not verified | Us: a picture with themed icons on | Small | Looks only | – |
| Brand mark (7) | Built, not verified | Us: a picture of the opening page | None | Looks only | – |
| Privacy policy, terms, guidelines (24) | Built, not verified | The owner's facts and a lawyer. The pages open in the pilot app [project] | Two adults can read them | Blocks: needs hosted pages | – |
| Invitation link (11) | Partial | A domain. The web page is built [project] | None: the code is enough | Harder to invite people | Domain, later |
| Favourite (17) | Built, not verified | Us: a check with motion on | None | Feel only | – |
| Button feedback (17) | Built, not verified | Us: a check with motion on | None | Feel only | – |
| Loading (17) | Built, not verified | Us: a check with motion on | None | Feel only | – |
| External keyboard (25) | Built, not verified | Us: a letter typed, sent and opened by keys; the way there works [project] | None | Accessibility | – |
| Letter hidden in the app switcher (21) | Partial | Older Android and iPhone tried. Then a choice | Someone holding the unlocked phone can see the open letter | The same | Accept, or block it and screenshots too? |
| Costs for 100 to 100,000 people, all items (31) | Built, not verified | Us: prices checked at the source | None: $0 at home | Budget | Any paid plan |
| Recovery when the mailbox is lost (10) | Partial | A rule for support, for people without a recovery code [project] | None at home: the codes stay on the computer | People without a code could lose their letters | How support checks who is asking |
| iPhone (25) | Built, not verified | A real iPhone. The simulator with a test server is done [project] | iPhones can't take part | Blocks iPhone | Mac minutes on GitHub; Apple account |
| iPhone pictures (30) | Partial | Us: the simulator has letters now; pictures in the store's size are to be taken | None | Blocks the App Store | – |
| iPhone icons (7) | Built, not verified | Us: the simulator's home screen | None | Looks only | – |
| Order of focus, listening to it (25) | Built, not verified | A person who listens to TalkBack; VoiceOver needs an iPhone | Only for people who use one | Accessibility | Who listens |
| Slower phones (17) | Built, not verified | A real, older phone | The two phones will show it | Feel on cheap phones | – |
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
| Supabase, Postgres, email-code sign-in | Verified | [record] `data/live.test.ts:166-508` | |
| Row-level security, server functions | Verified | [record] `db/access.test.mjs:47,60,164`; `0200:652` | |
| Encrypted SQLite, system key store | Verified | [run] `data/device.test.ts:90-202`; [record] file read on a virtual phone | iPhone not checked |
| Full-text search | Deferred by decision | `app.config.ts:143` has FTS off; DECISIONS 12: scan of normalised text | |
| State split: server, stored, screen | Verified | [run] read: `data/scope.ts` (server copy), SQLite (kept), `state/runtime.ts` and hooks (screen) | |
| Animations on the native thread, own vector art | Verified | [run] read: every animation in `src` uses Reanimated, none the older `Animated`; `art/*.tsx` | How smooth it is: see 17 |
| Local, staging and production settings | Verified | [run] `data/device.test.ts:444-461`; `eas.json:5-25` ("preview" is staging) | A staging server needs an account |
| `.env.example`, no server key in the app | Verified | [run] `data/device.test.ts:414` refuses secret keys | |

## 7 and 8. Look and brand

| Requirement | Status | Evidence | What is missing |
|---|---|---|---|
| Eight palette colours exactly as given | Verified | [run] read against the brief: `ui/theme/palette.ts:2-11` | |
| Complete dark palette | Verified | [run] every text, outline and paper measured in both, `domain/contrast.test.ts:27-59`; `screens/settings/switches.test.tsx:106` | |
| Serif headings, sans body, handwriting sparingly | Verified | [run] looked at pictures of the running app; Fraunces, Nunito Sans, Caveat (open licences), `ui/theme/typography.ts` | |
| Spacing, corners, shadows as tokens | Verified | [run] read: `ui/theme/tokens.ts:1-45` | |
| App icon: folded envelope, diagonal fold, flower seal | Verified | [run] looked at `assets/images/icon.png`: envelope, diagonal fold, flower | Looked at as a file, not on a home screen |
| Android adaptive and one-colour icon | Built, not verified | `assets/images/adaptive-*.png`; [run] looked at the coloured one | The one-colour version is white on nothing; it has to be seen on a phone with themed icons |
| iPhone icons | Built, not verified | `assets/images/icon*.png` | Never seen on an iPhone |
| Splash, light and dark | Verified | [run] looked at both files, and at pictures of the app starting on a virtual phone, light and dark | iPhone not checked |
| Brand mark | Built, not verified | `art/BrandMark.tsx`, while the app opens and on the cover | In none of the pictures |
| Empty-state illustrations | Verified | [run] looked at pictures of the running app: mailbox, owl, cat, fox, parent and child; `art/Illustration.tsx` | |
| Envelopes, stamps, seals, paper details, navigation icons | Verified | [run] looked at pictures of the running app, light and dark; `art/EnvelopeParts.tsx`, `StampArt.tsx`, `SealArt.tsx`, `StationeryArt.tsx`, `Icon.tsx` | |
| Store graphics | Verified | [run] looked at `assets/store/feature-graphic.png`; the 6 Android pictures: see 30 | |
| No placeholders, emoji icons or foreign artwork | Verified | [run] search of `src`, `site`, `scripts`: no TODO, lorem or "coming soon" in the app | Marked gaps in `site/` wait for the owner |
| Taglines | Verified | [run] `app/(start)/welcome.tsx:85`, `screens/start/arriving.test.tsx:48`; `site/index.html`, `STORE_LISTING.md` | |

## 9. Navigation

| Requirement | Status | Evidence | What is missing |
|---|---|---|---|
| Home, Questions, Archive, People | Verified | [record] journeys 02, 03, 06; `app/(tabs)/_layout.tsx` | |
| Prominent Write button | Verified | [record] journey 02; `app/(tabs)/_layout.tsx:71` | |
| Way to profile, settings, stamp book, personalisation, privacy, help | Verified | [run] every row is tapped and leads to a page that exists, `screens/settings/pages.test.tsx:132`; [record] journeys 07, 08, 10 | |
| Android back | Verified | [record] journey 03; `ui/useHardwareBack.ts` | |
| Keyboard and safe areas | Verified | [record] looked at on small and large screens and sideways, `.maestro/extra/shapes.yaml`; `ui/components/Screen.tsx:36` | iPhone not checked |
| Small phones, 200% text | Verified | [record] photographed; [run] `domain/typography.test.ts:22` | |
| Large phones, tablets, rotation | Verified | [record] looked at: tablet upright and sideways, phone sideways, `.maestro/extra/shapes.yaml`; turning while a letter opens, `disturbed.yaml` | Pretended sizes on one virtual phone |

## 10. First start and sign-in

| Requirement | Status | Evidence | What is missing |
|---|---|---|---|
| Three intro pages with the given words | Verified | [run] `screens/start/arriving.test.tsx:48` turns the pages; words read against the brief, `welcome.tsx:15-19`; [record] journey 01 | |
| Skip | Verified | [record] journey 01; `welcome.tsx:73` | |
| Create account, sign in, code, stay signed in | Verified | [record] journey 01; [run] `data/device.test.ts:231-314`, `runtime.test.ts:20-49` | |
| Never tells whether an address has an account | Verified | [record] `data/live.test.ts:292` | The sign-in service itself can be probed (SECURITY, finding 7) |
| Account recovery with a code | Verified | [run] a new sign-in brings everything back, `data/sync.test.ts:16` | |
| Recovery when the mailbox is lost | Partial | The address can be changed in time, with a code from both mailboxes: `app/settings/email.tsx`; [run] `screens/settings/email.test.tsx:29-69`, `data/device.test.ts:322`; [record] `data/live.test.ts:436`. [project] A recovery code works from 7 days after it was made: `db/recovery.test.mjs` | Whoever has neither mailbox nor code needs a person. How that person checks who is asking is for the owner to decide |
| Sign out | Verified | [run] `data/runtime.test.ts:121-156` | |
| Terms, also after a change | Verified | [record] `data/live.test.ts:321`; `app/(start)/terms.tsx`; `screens/shared/doors.test.tsx` | |
| Privacy policy before joining | Verified | `app/(start)/profile.tsx:137-145`: the links are always there; [project] tapped in the pilot app on Android 16, terms, guidelines and policy each open | They open only when the build has a website address. The pilot serves the pages itself |
| Neutral age question before the address | Verified | [run] `screens/start/age.test.tsx:19-39`; [record] journey 01 | |
| No notification or contacts request | Verified | [record] journeys 01, 07; permission list in QA_RESULTS | |
| Name, avatar, favourite paper | Verified | [record] journey 01; `profile.tsx:118-134` | |
| Add someone, practise or look around | Verified | [record] journeys 01 and 06; [run] the practice letter, `screens/letters/first-letter.test.tsx:20,33`; `app/(start)/first-steps.tsx` | The practice letter has no journey |
| Practice that can't send | Verified | [run] `data/device.test.ts:484-491` | |

## 11. IDs and connections

| Requirement | Status | Evidence | What is missing |
|---|---|---|---|
| Internal id never shown as public id | Verified | [record] `db/account.test.mjs:25` | |
| Note ID: short, random, unique, can be replaced | Verified | [record] `db/account.test.mjs:84`, `parity.test.mjs:56`; `features/settings/NoteIdSection.tsx` | |
| Exact lookup, adults only | Verified | [record] `db/people.test.mjs:14,63`; DECISIONS 7 | |
| No directory, no enumeration, limits | Verified | [record] `db/people.test.mjs:14,63,118`, `promise.test.mjs:199` | |
| One-time invitation code | Verified | [record] `db/people.test.mjs:83`, `concurrency.test.mjs:84` | |
| Invitation link | Partial | [record] journey 06; [run] the shared text begins with the code and works without the link, `screens/people/together.test.tsx:37-51`; DECISIONS 24 | Only `thenote://`. [project] The page for a web link is built, `site/invite.html`; it needs a domain |
| QR code (first brief) | Verified | [run] read back from what is drawn, without the library that made it, `screens/people/qr.test.tsx:71` | No real camera has scanned it |
| Both accept | Verified | [record] `db/people.test.mjs:141`; journey 06 | |
| Pending list, take back, decline | Verified | [record] `db/people.test.mjs:49,74` | |
| Remove, block, unblock | Verified | [record] `db/people.test.mjs:181`; journey 06 | |
| Report a person, also from a request | Verified | [record] `db/people.test.mjs:229` | |
| Address never shown in a search | Verified | [record] `db/people.test.mjs:14` | |
| Labels: Partner, Friend, Best friend, Parent, Child, Sibling, Family, Someone special, Custom | Verified | [record] `db/people.test.mjs:158`, `parity.test.mjs:21`; `domain/catalog.ts:50-59` | |
| Private nickname | Verified | [run] `data/outbox.test.ts:437`, `screens/people/together.test.tsx:123`; [record] `data/live.test.ts:197` | |
| Paper for that person | Verified | [run] `screens/people/just-for-you.test.tsx:21`; [record] `db/people.test.mjs:158` | |
| Colour for that person | Verified | [run] `screens/people/just-for-you.test.tsx:21`; all can be read, `domain/contrast.test.ts:59` | |
| Favourite person | Verified | [run] `screens/people/just-for-you.test.tsx:21` | |
| Notifications for that person | Verified | As decided (DECISIONS 19): "Quiet". [run] `screens/letters/lists.test.tsx:134`, `screens/people/together.test.tsx:102`, `screens/settings/email.test.tsx:85` | Changes only where letters stand on Home; the app sends no notification about people |
| Label gives no rights | Verified | [record] `db/people.test.mjs:158`; labels are read by no permission check | |

## 12. Home

| Requirement | Status | Evidence | What is missing |
|---|---|---|---|
| Greeting | Verified | [record] journey 01; `app/(tabs)/index.tsx:22,126` | |
| Received letters as envelopes | Verified | [record] journey 02 | Questions stand here too, not only notes |
| Envelope shows name, date, design, stamp or seal; no text | Verified | [run] `screens/letters/lists.test.tsx:37` | |
| Sent | Verified | [record] journey 04 opens it; [run] `screens/letters/letter.test.tsx:33` | |
| Drafts | Verified | [run] `screens/letters/lost-words.test.tsx:100`, `kept-words.test.tsx:102` | |
| Filter by person | Verified | [run] `screens/letters/finding.test.tsx:85` | |
| Settings, stamp book | Verified | [record] journeys 07 and 08; `app/(tabs)/index.tsx:129-130` | |
| No loud unread counter | Verified | [run] read: the only number is the count of one's own drafts, `app/(tabs)/index.tsx:148` | |
| Empty text, action without people | Verified | [record] journey 01; `app/(tabs)/index.tsx:108-116` | |
| Hundreds of letters | Verified | [record] 10,000 on a virtual phone; [run] `data/hooks.test.tsx:41` | |
| Offline and server error | Verified | [run] banner and page, both reasons, and trying again: `screens/letters/finding.test.tsx:48,67` | |

## 13. Notes

| Requirement | Status | Evidence | What is missing |
|---|---|---|---|
| Choose the person | Verified | [record] journey 02 | |
| Choose paper, envelope, stamp, seal | Verified | [run] all four chosen and sent, `screens/letters/choices.test.tsx:25`; [record] `db/letters.test.mjs:15` | |
| Preview | Verified | [run] `screens/letters/choices.test.tsx:25` | |
| Save and edit a draft | Verified | [run] `data/hooks.test.tsx:261`, `screens/letters/write.test.tsx:90` | Saves by itself; there is no "Save draft" button |
| Confirm person and content | Verified | [run] `screens/letters/write.test.tsx:41`; `write.tsx:144` | |
| 1,500 characters | Verified | [run] `domain/domain.test.ts:36`; [record] `db/parity.test.mjs:89`; DECISIONS 23 | Counts code points: a family emoji counts as up to seven |
| Emoji, several lines, other scripts | Verified | [run] `domain/domain.test.ts:41`, `data/search.test.ts:49,54` | |
| Count only near the limit | Verified | [run] `domain/domain.test.ts:50` | |
| An idea never replaces typed words | Verified | [run] `screens/letters/write.test.tsx:106` | |
| Fold, put in envelope, seal, stamp | Verified | [run] every step in its order, `screens/letters/sealing.test.tsx:86` | |
| "Tucked away for …" only after the server accepted | Verified | [run] `write.test.tsx:41-57`, `data/outbox.test.ts:23` | |
| Shows an earned stamp | Verified | [run] `screens/settings/switches.test.tsx:135`; [record] `data/live.test.ts:184` | |
| No double sending | Verified | [run] `write.test.tsx:41`, `data/outbox.test.ts:34-81`; [record] `db/concurrency.test.mjs:15` | |
| Envelope opens, paper and text appear | Verified | [run] `screens/letters/letter.test.tsx:50`, `opening.test.tsx:63-131`; [record] journey 02 | |
| Favourite | Verified | [record] journey 08; saving: [run] `data/outbox.test.ts:389-429` | |
| Archive ("Put away") | Verified | [run] `screens/letters/letter.test.tsx:71-89`; [record] journey 08 | |
| Report the letter | Verified | [record] `db/safety.test.mjs:19`; `app/report.tsx` | |
| No reply field; a separate "Write a note of your own" | Verified | [run] read: `app/letter/[id].tsx:180` is the only way on | |
| Sender learns nothing | Verified | [run] `letter.test.tsx:33`; [record] `db/letters.test.mjs:102`, `promise.test.mjs:67` | |

## 14. Questions and answers

| Requirement | Status | Evidence | What is missing |
|---|---|---|---|
| Person, paper, stamp, preview, draft, send | Verified | [record] journey 03; [run] `write.test.tsx:98` | |
| 400 characters | Verified | [run] `domain/domain.test.ts:45`; [record] `db/letters.test.mjs:28` | |
| Received, sent, answered lists | Verified | [run] `screens/letters/finding.test.tsx:99`; [record] journey 09 | |
| Kept for later | Verified | [record] journey 09, `db/letters.test.mjs:134`; `app/letter/[id].tsx:173` | The filter for it on Questions is not tapped |
| Drafts | Verified | [run] only drafts of questions, `screens/letters/gentle.test.tsx:92` | |
| Unfinished answer saved privately, continued later | Verified | [record] journey 03; [run] `kept-words.test.tsx:102` | |
| Draft survives a lost question or another phone's answer | Verified | [run] `lost-words.test.tsx:69-82`, `outbox.test.ts:339-356` | |
| Send the answer once | Verified | [run] `letter.test.tsx:125`, `outbox.test.ts:328`; [record] `db/letters.test.mjs:79` | |
| Archive a question | Verified | [run] with "Undo", `screens/letters/finding.test.tsx:172` | |
| "Take all the time you need." | Verified | [run] read: `app/letter/[id].tsx:167` | |
| No waiting time, reminder, or hint for the sender | Verified | [record] `db/promise.test.mjs:67`; [run] `letter.test.tsx:33` | |
| Question and answer stay together, for both | Verified | [record] `data/live.test.ts:184`, journey 09 | |
| Question looks different from answer | Verified | [run] looked at pictures of the running app; `features/letters/LetterText.tsx` | |
| Not a chat: one answer only | Verified | [record] `db/letters.test.mjs:79`, `concurrency.test.mjs:34` | |
| 24 or more prompts in 8 groups, with the 5 examples | Verified | [run] `domain/domain.test.ts:58`; 32 in `domain/prompts.ts` | Notes have 10 beginnings of their own: `screens/letters/gentle.test.tsx:41` |

## 15. Archive and search

| Requirement | Status | Evidence | What is missing |
|---|---|---|---|
| Views: Notes, Questions, Favorites | Verified | [run] `lists.test.tsx:149`, `search.test.ts:149` | "Archive" holds every letter; what was archived is a mark and a filter |
| Filter: person | Verified | [run] `lists.test.tsx:149`, `search.test.ts:149` | |
| Filter: sent, received | Verified | [run] `search.test.ts:149` | |
| Filter: favourites | Verified | [run] `search.test.ts:149` | |
| Filter: answered | Verified | [run] `search.test.ts:149` | |
| Filter: type | Verified | [run] `lists.test.tsx:149` | |
| Filter: date | Verified | [run] own months, `screens/letters/gentle.test.tsx:107-138`; periods, `lists.test.tsx:149` | Months, not single days |
| Searches notes, questions, answers, names, nicknames | Verified | [run] `search.test.ts:75`, `kept-words.test.tsx:124` | A sealed letter is found by name only, so that a word inside can't give it away |
| Case, accents, other scripts, special characters | Verified | [run] `search.test.ts:26-143` | |
| Fast, on the device | Verified | [run] `search.test.ts:187`: 10,000 letters, 8 to 12 ms on this computer; [record] 0.1 s on a virtual phone | No physical phone |
| Highlight | Verified | [run] `data/hooks.test.tsx:23`; bold, underline and colour, `features/letters/Marked.tsx` | |
| Pages | Verified | [run] `search.test.ts:172` | |
| Clear empty result | Verified | [run] `screens/letters/finding.test.tsx:126` | |
| No search history | Verified | [run] read: the words live only in the screen's state, `archive.tsx:24` | |
| Reopen | Verified | [run] `screens/letters/finding.test.tsx:140` | |
| Restore | Verified | [run] `screens/letters/finding.test.tsx:164`; Undo, `letter.test.tsx:89` | |
| Add and remove favourite | Verified | [run] `outbox.test.ts:389-429` | |
| Delete one's own copy, explained | Verified | [run] `letter.test.tsx:100`, `sync.test.ts:69` | |
| Back to the same results | Verified | [run] `screens/letters/finding.test.tsx:140` | |
| Archiving or deleting never changes the other side | Verified | [record] `db/letters.test.mjs:102,125` | |

## 16. Stamps and stationery

| Requirement | Status | Evidence | What is missing |
|---|---|---|---|
| Free: Little Heart, Sprout, Moon | Verified | [record] `db/account.test.mjs:25`; `catalog.ts:31-33` | |
| Paper Crane at 1 day | Verified | [record] `data/live.test.ts:184`, `db/letters.test.mjs:154` | |
| Strawberry 3, Sleepy Cat 5, Teacup 8, Firefly 12 | Verified | [record] `db/letters.test.mjs:154`, `parity.test.mjs:21` | |
| Wildflower 16, Crescent Moon 21, Tiny Planet 28, Golden Envelope 36 | Verified | [record] `db/letters.test.mjs:154`, `parity.test.mjs:21` | |
| Never in a row, never reset, one a day in UTC | Verified | [record] `db/letters.test.mjs:154-188` | |
| Failed, repeated, practice, answers, opening: nothing earned | Verified | [record] `db/letters.test.mjs:154`, `concurrency.test.mjs:15,74`; [run] `device.test.ts:491` | |
| Decided on the server, can't be claimed | Verified | [record] `db/letters.test.mjs:154`, `access.test.mjs:164` | |
| Unlocks stay private | Verified | [record] `db/access.test.mjs:164` | |
| Use an earned stamp, keep a favourite | Verified | [run] `screens/settings/switches.test.tsx:180`, `screens/letters/choices.test.tsx:25` | |
| Album, outlines of locked stamps, kind words | Verified | [run] `screens/letters/gentle.test.tsx:153-162`; read: `features/stamps/AlbumPage.tsx` | |
| Celebration, can be switched off | Verified | [run] `screens/settings/switches.test.tsx:134-141` | |
| Papers: Meadow, Sunset, Midnight, Sunday Morning, Little Garden, Cloud Nine | Verified | [run] names read, `domain/catalog.ts:5-12`; each measured, `domain/contrast.test.ts:27-42` | Their drawings: see 7 |
| Each: paper colour, envelope colours, accent, detail | Verified | [run] looked at pictures of the running app; `ui/theme/stationery.ts:38-102`; measured, `domain/contrast.test.ts:27-42` | The envelope's shape is chosen apart |
| Each: readable text | Verified | [run] `domain/contrast.test.ts:27-66`, light and dark, envelopes too | |
| No purchases | Verified | [run] read: no store or payment package in `package.json` | |
| Ready for paid collections without rebuilding | Deferred by decision | DECISIONS 25: nothing prepared in code. Plan in `PRODUCT.md:63` | Only stamps have an owner check on the server |

## 17. Animations

| Requirement | Status | Evidence | What is missing |
|---|---|---|---|
| Envelope opening and letter reveal | Verified | [run] `screens/letters/opening.test.tsx:63-131`; `ui/components/EnvelopeOpening.tsx`, 2.36 s in all | How smooth it is was not measured |
| Folding, seal, stamp | Verified | [run] `screens/letters/sealing.test.tsx:86-126`; 3 s in all | How smooth it is was not measured |
| Favourite | Built, not verified | `Celebrate.tsx:85`; [run] outline or solid, `screens/shared/controls.test.tsx:86`; [project] the movement, `screens/shared/motion.test.tsx` | Nobody has judged its smoothness on a real phone |
| Collectible | Verified | [run] `screens/settings/switches.test.tsx:134-141`; `Celebrate.tsx` | |
| Archive transition | Verified | [run] `screens/letters/letter.test.tsx:89`; [record] journey 08; `ui/components/PutAway.tsx` | The movement itself was read, not looked at |
| Button feedback | Built, not verified | Colour change in `Button.tsx:52`, slight shrink of cards in `LetterCard.tsx`; [project] the movement, `screens/shared/motion.test.tsx` | Nobody has judged its smoothness on a real phone |
| Loading | Built, not verified | `States.tsx:67`; [run] says "Loading" once, `screens/shared/controls.test.tsx:125`; [project] the movement, `screens/shared/motion.test.tsx` | Nobody has judged its smoothness on a real phone |
| 200 to 550 ms, skippable | Verified | As decided (DECISIONS 32): the opening takes 2.4 s, the sealing 3. [run] one tap ends them within 550 ms: `opening.test.tsx:110`, `sealing.test.tsx:103` | Petals drift for 1.1 s |
| Reduced motion, animations off, vibration off | Verified | [run] `screens/settings/switches.test.tsx:114,124`, `opening.test.tsx:123` | |
| Interrupted | Verified | [run] `opening.test.tsx:91-110`, `sealing.test.tsx:116`, `choices.test.tsx:51`; [record] app left while a letter opens, `.maestro/extra/disturbed.yaml` | |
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
| Letters, answers, drafts, settings, queue kept encrypted | Verified | [run] `device.test.ts:90-172`; [record] files read on a virtual phone | |
| What stays and what follows is written down | Verified | [run] read: `PRIVACY.md`, `RECOVERY.md` | |
| Another device gets everything back | Verified | [run] `two-devices.test.ts:22`, `sync.test.ts:16`; [record] journey 02 (sign-in after another person) | |
| Read, search, write offline | Verified | [run] `runtime.test.ts:27`; [record] journey 04 | |
| Queue goes out later, once, also after a crash | Verified | [run] `outbox.test.ts:34-98`; [record] journey 04 | |
| States: draft, waiting, sent, failed, needs attention | Verified | [run] `outbox.test.ts:115-162`, `unsent.test.tsx:35-77` | Failed and "needs a look" are one state with a reason |
| No duplicates, limited retries, conflicts | Verified | [run] `outbox.test.ts:108-138,339` | |
| Pages saved whole, only changes, deletions stay | Verified | [run] `sync.test.ts:16-84` | |
| Permission checked again when sending | Verified | [run] `outbox.test.ts:138`; [record] `data/live.test.ts:281`, `db/promise.test.mjs:136` | |
| Two accounts on one phone never mix | Verified | [run] `runtime.test.ts:174-200`, `hooks.test.tsx:242` | |
| Files and keys gone after sign-out | Verified | [run] `runtime.test.ts:122-145`; [record] on a virtual phone | |
| Child: only sends with a live check | Verified | [run] `outbox.test.ts:453-506` | |

## 20. Database

| Requirement | Status | Evidence | What is missing |
|---|---|---|---|
| All listed models, some combined | Verified | [run] counted: 29 tables in `0100`; combinations in DECISIONS 3 to 5 | Devices are the sign-in sessions |
| Keys, checks, indexes, transactions, migrations | Verified | [record] `db/performance.test.mjs:48`, CI resets from nothing | |
| Row-level security and policies | Verified | [record] `db/access.test.mjs:47,164` | |
| Safe functions | Verified | [record] `db/access.test.mjs:60-97` | |
| Generated database types | Deferred by decision | DECISIONS 21: written by hand. The shape of replies and arguments is compared with the real server: [record] `data/live.test.ts:508-538` | |
| No access to others' archive, letters, drafts, read state | Verified | [record] `db/access.test.mjs:164-265`, `letters.test.mjs:102`; drafts never leave the phone | |
| No false sender, stamps, guardian approval, second answer; blocked can't send | Verified | [record] `db/letters.test.mjs:57,79,154`, `family.test.mjs:46`, `concurrency.test.mjs:49` | |
| Made-up seed people only | Verified | [record] `db/security.test.mjs:682`; `seed.sql` | |

## 21. Security and privacy

| Requirement | Status | Evidence | What is missing |
|---|---|---|---|
| Least rights, closed by default | Verified | [record] `db/access.test.mjs:35-97` | |
| Session expiry and revocation | Verified | [record] `data/live.test.ts:307`, `db/access.test.mjs:104-129` | |
| Safe recovery | Verified | [record] `db/security.test.mjs:49-198` | See "mailbox is lost" in 10 |
| Input checks, limits | Verified | [record] `db/letters.test.mjs:28-46,196`, `concurrency.test.mjs:92` | |
| Encryption on the way | Blocked externally | Production refuses plain http: [run] `device.test.ts:414`. [project] The pilot speaks TLS 1.2 or newer only, with its own authority: [QA_RESULTS.md](QA_RESULTS.md) | Hosted server |
| Errors and logs without private text | Verified | [run] `device.test.ts:499`; [record] phone log read | |
| Dependency review | Verified | [run] `npm audit --omit=dev --audit-level=critical` passes: 24 entries, 2 high, none critical; the same in CI. Reviewed in SECURITY, "Libraries" | High ones don't stop CI |
| Export | Verified | [record] `data/live.test.ts:495`, `db/safety.test.mjs:275` | |
| Delete account | Verified | [record] `data/live.test.ts:495`, journey 05, `db/safety.test.mjs:294` | |
| Backup and restore | Verified | [record] practised with made-up data on the local server, 17 of 17 steps; script tests; `RECOVERY.md` | Hosted: not yet. I didn't repeat the exercise |
| No trackers, no claim of end-to-end encryption | Verified | [run] read: `package.json`; `app/settings/privacy.tsx`, `site/index.html` say it plainly | |
| Block, report, disconnect, manage privacy | Verified | [record] `db/people.test.mjs`, `safety.test.mjs`; journey 06 | |
| Contact support | Verified | [run] with and without an address, and without an email app: `screens/settings/pages.test.tsx:168` | The build still needs the owner's address |
| Letter hidden in the app switcher | Partial | [run] the cover, `screens/settings/switches.test.tsx:233`; pictures on Android 16: blank once the app was left; `plugins/private-recents.js` for Android 13 and newer | Going there straight from an open letter shows its text, on the same pictures. Accepted in SECURITY. Older Android and iPhone not tried. Not asked for in the brief |

## 22. Age and child safety

| Requirement | Status | Evidence | What is missing |
|---|---|---|---|
| Official rules checked | Built, not verified | `CHILD_SAFETY.md` with sources | A lawyer has not read it |
| Under 12: no account, kind words | Verified | [run] `age.test.tsx:22`, `device.test.ts:424`; [record] `db/account.test.mjs:46` | |
| 12: parent sets it up after consent | Verified | [run] `guardian.test.tsx:41`; [record] `data/live.test.ts:356`, `db/family.test.mjs:12`, journey 10 | |
| 12: real consent provider | Blocked externally | Signed webhook built: [run] `consent-webhook.test.ts` | Contract with a provider, and a lawyer |
| 12: test consent refused in production | Verified | [record] `db/family.test.mjs:157` | |
| 12: parent approves each person | Verified | [record] `db/family.test.mjs:64,105` | |
| 12: not findable, no invitations of their own | Verified | [run] `people.test.tsx:35`; [record] `db/account.test.mjs:64` | |
| 12: parent pauses sending | Verified | [run] `write.test.tsx:117`; [record] `db/family.test.mjs:116` | |
| 12: take back permission, export, delete, release | Verified | [run] `screens/settings/release.test.tsx`; [record] `data/live.test.ts:356`, `db/family.test.mjs:130-268` | |
| 12: safety lessons | Verified | [record] journey 10; [run] again before the first letter, `screens/letters/choices.test.tsx:80-102` | |
| 12: child reports without the parent | Verified | [record] `db/family.test.mjs:130` | |
| 12: warned before control ends at 13 | Verified | [run] `screens/settings/email.test.tsx:76`; `app/settings/account.tsx:91-94` | Stands in Account; nothing calls the child there |
| 13 to 17: no Note ID, invitation only | Verified | [run] `people.test.tsx:48`; [record] `db/account.test.mjs:64` | |
| 13 to 17: told when someone is an adult, asked first | Verified | [run] `invite.test.tsx:48`, `people.test.tsx:56`; [record] `db/security.test.mjs:779` | |
| 13 to 17: guardian limits "when appropriate" | Deferred by decision | DECISIONS 20, with the reason | |
| 18 and older: mutual acceptance | Verified | [record] `db/people.test.mjs:141` | |
| Birth date hardly kept | Verified | [record] `db/account.test.mjs:25`; DECISIONS 9 | |
| Store age signals | Verified | [run] `device.test.ts:49-82`, `runtime.test.ts:242` | Tried with made-up signals; real ones need store accounts |

## 23. Moderation

| Requirement | Status | Evidence | What is missing |
|---|---|---|---|
| Guidelines, terms | Built, not verified | `site/guidelines.html`, `site/terms.html` | Legal review |
| Reports with status | Verified | [record] `db/safety.test.mjs:19-41`; `app/settings/reports.tsx` | |
| Word filter | Verified | [record] `db/letters.test.mjs:46` | English only |
| Moderator tool, only the reported letter, every step logged | Verified | [record] `db/safety.test.mjs:19,69` | The command-line tool itself was not run |
| Urgent reports, legal hold | Verified | [record] `db/safety.test.mjs:55,343` | The alert was never delivered to a real address |
| Appeals | Verified | [record] `db/safety.test.mjs:118,178` | |
| Duties before launch | Blocked externally | `MODERATION.md:91` | People, and registration with NCMEC |

## 24. Settings

| Requirement | Status | Evidence | What is missing |
|---|---|---|---|
| Name, avatar | Verified | [run] `screens/settings/pages.test.tsx:48-60` | |
| Note ID: copy, share, replace, switch off | Verified | [run] `screens/settings/pages.test.tsx:68,79`, `switches.test.tsx:151` | |
| Email | Verified | [run] `screens/settings/email.test.tsx:29-69`; [record] `data/live.test.ts:436`, `db/security.test.mjs:173` | |
| Recovery | Verified | [run] read: `app/settings/account.tsx:72-79` | |
| Devices: see, sign out one or all | Verified | [record] `db/account.test.mjs:110`; `devices.tsx` | |
| Sign out, says what would be lost | Verified | [run] `screens/settings/data.test.tsx:85` | |
| Delete account | Verified | [run] `data.test.tsx:20`; [record] journey 05 | |
| Light, dark, system | Verified | [run] `screens/settings/switches.test.tsx:106`; [record] both photographed | |
| Paper, envelope, stamp, seal | Verified | [run] all four reach the next letter, `screens/settings/switches.test.tsx:167` | |
| Animations, vibration, celebrations | Verified | [run] `screens/settings/switches.test.tsx:114-141` | |
| Who can reach you | Verified | [run] `screens/settings/switches.test.tsx:151`; `app/settings/privacy.tsx` | |
| Invitations | Verified | [run] with their number, `screens/settings/pages.test.tsx:141` | |
| Blocked people | Verified | [run] `screens/settings/pages.test.tsx:91-106` | |
| Privacy policy, terms, guidelines | Built, not verified | `SiteRow` in `parts.tsx`: web pages | Without a website address the row only says so. The pilot serves the pages itself |
| Export, delete | Verified | [run] deletion, `screens/settings/data.test.tsx:20`; [record] `data/live.test.ts:495` | |
| Reminder and time | Verified | [record] journey 07 | |
| Notifications: single people | Verified | [run] a link to People, `screens/settings/email.test.tsx:85`; `app/settings/notifications.tsx:120-125`; DECISIONS 19 | |
| Text size | Verified | [record] 200% looked at; [run] `domain/typography.test.ts:22`; `app/settings/accessibility.tsx:30` | |
| Reduce motion | Verified | [run] `screens/settings/switches.test.tsx:114`; `app/settings/accessibility.tsx` | |
| Contrast | Verified | [run] `domain/contrast.test.ts:27-66`; explained in `app/settings/accessibility.tsx` | There is no switch for more contrast |
| Family: guardians, people, sending, permission, child account | Verified | [run] `pairing.test.tsx`, `release.test.tsx`, `data.test.tsx:53`; `app/family/` | |
| Help, questions, report a problem, version | Verified | [run] `screens/settings/pages.test.tsx:151-168` | |

## 25. Accessibility

| Requirement | Status | Evidence | What is missing |
|---|---|---|---|
| Names for screen readers | Verified | [run] the screen tests find controls by them | Only for the screens with tests |
| Order of focus, listening to it | Built, not verified | [run] words stay hidden from a screen reader until they can be read, `screens/letters/opening.test.tsx:63,78` | Nobody has listened to TalkBack or VoiceOver. TalkBack works on a virtual phone |
| Touch size 48 | Verified | [run] over 50 controls, at 100% and 200% text, `screens/shared/controls.test.tsx:35` | Shared controls; one drawn by a single page is not measured |
| Text to 200% | Verified | [run] `domain/typography.test.ts:22`; [record] photographed | Large titles stop growing at 1.5 to 1.8 times, tab names at 1.1 |
| Strong contrast on every paper | Verified | [run] `domain/contrast.test.ts:27-66` | |
| Not by colour alone | Verified | [run] `screens/shared/controls.test.tsx:82` | |
| Errors read out | Verified | [run] `screens/shared/controls.test.tsx:103`, `screens/letters/sending.test.tsx:48` | Nobody has listened to it |
| External keyboard | Built, not verified | Focus ring in `Tap.tsx`; [run] looked at pictures: Tab marks "Questions" in the bar clearly, Enter opens it; [project] person, idea, envelope and dialogs by keys alone, Escape repaired (`plugins/escape-closes-dialogs.js`) | A letter typed, sent and opened by keys alone |
| Slow connection | Verified | [record] journey 02 at EDGE speed; [run] `data/runtime.test.ts:135` | |
| Long names, long notes | Verified | [record] looked at: a name of 40, a note of 1,500 characters, also at 200% text | |
| iPhone | Built, not verified | `.github/workflows/ios.yml`, `.maestro/ios`; [project] nine journeys with a server and the check of the files passed in the simulator on `8c8aa07` | A real iPhone |

## 26. Visual review

| Requirement | Status | Evidence | What is missing |
|---|---|---|---|
| Running app looked at, one refinement round | Verified | [record] `AGENT_REVIEWS.md`, "Visual refinement" | |
| Every primary screen | Verified | [project] `docs/gallery`: 69 screens, light and dark, now also the rare ones; [run] looked at 32 of the 118 pictures of an earlier set | |
| Dead links, idle controls | Verified | [run] read: every row in settings and help leads somewhere or says why not | |

## 27. Required tests

| Requirement | Status | Evidence | What is missing |
|---|---|---|---|
| 1 Partners | Verified | [record] journeys 02, 06 and 08 | |
| 2 Question | Verified | [record] journey 09, `data/live.test.ts:184` | |
| 3 Parent and child | Verified | [record] journey 10: permission, joining, the parent's letter, opened and put away by the child, permission taken back; `data/live.test.ts:356`, `db/family.test.mjs:64,130` | |
| 4 Friends and a stamp | Verified | [record] journey 08: the Paper Crane is in the book and the words of a locked one are gone (I read its log; the log of a new person shows that those words do appear); the server gives the stamp, `data/live.test.ts:184`; [run] it can be used, `screens/settings/switches.test.tsx:135,180` | |
| 5 New device | Verified | [record] journey 08 (letters and search), `data/live.test.ts:212` (letters, stamps, settings); [run] `data/integrity.test.ts:550` | |
| 6 Offline and once | Verified | [run] `outbox.test.ts:50-88`; [record] journey 04, `db/concurrency.test.mjs:15` | |
| 7 Blocking | Verified | [record] journey 06, `db/people.test.mjs:181`; [run] `outbox.test.ts:138` | |
| 8 Deletion | Verified | [record] journey 05, `db/safety.test.mjs:294`, `data/live.test.ts:495`; [run] `sync.test.ts:57` | |
| Wrong or old sign-in codes | Verified | [record] real codes after 9 and 11 minutes, `db/security.test.mjs:156`; a wrong one, `data/live.test.ts:292`; [run] `screens/start/arriving.test.tsx:79` | |
| Expired sessions | Verified | [record] `db/access.test.mjs:116`; [run] `runtime.test.ts:156-164` | |
| Same account twice | Verified | [record] `db/account.test.mjs:39`; `0300:210` | |
| Bad or old invitations | Verified | [record] `db/people.test.mjs:83` | |
| Two devices, two answers | Verified | [run] `two-devices.test.ts:22-48`; [record] `db/concurrency.test.mjs:34` | |
| Double tap | Verified | [run] `write.test.tsx:41`, `letter.test.tsx:125` | |
| Broken transactions, migration recovery | Verified | [run] `sync.test.ts:130-141` | |
| Midnight | Verified | [record] `db/letters.test.mjs:179` | |
| Direct calls, policies, isolation | Verified | [record] `db/access.test.mjs` | |
| False consent | Verified | [record] `db/family.test.mjs:157,205`; [run] `consent-webhook.test.ts:12` | |
| Failed sync | Verified | [run] `sync.test.ts:40` | |
| 10,000 letters | Verified | [run] `search.test.ts:187`; [record] `db/performance.test.mjs:28` | |
| Settings switches | Verified | [run] `screens/settings/switches.test.tsx:106-180` | |

## 28 and 29. Code review and CI

| Requirement | Status | Evidence | What is missing |
|---|---|---|---|
| Independent code clean-up | Verified | [record] `AGENT_REVIEWS.md`, typecheck, lint; [run] app tests pass after it | |
| One source for limits, colours, errors, routes | Verified | [record] `db/parity.test.mjs`; `domain/`, `ui/theme/`, `ui/routes.ts` | |
| CI: install, types, lint, tests, config, bundles, database, secret scan | Verified | `.github/workflows/ci.yml`; since the first audit also script tests, the pilot server, known weaknesses, and live tests that may not skip | [project] green on `8c8aa07`: [CI](https://github.com/amanda-mwu/theNote/actions/runs/51562459248), [secrets](https://github.com/amanda-mwu/theNote/actions/runs/51562459325) |

## 30. Release

| Requirement | Status | Evidence | What is missing |
|---|---|---|---|
| Names, ids, versions, three build kinds | Verified | [run] `domain/variants.test.ts:19,28`; `eas.json` | The final ids are the owner's choice |
| Installable Android build | Verified | [record] QA_RESULTS, `npm run build:android:test` | |
| Android App Bundle | Verified | [record] test variant builds | |
| Signed bundle | Blocked externally | `RELEASE.md` | Expo and Google accounts |
| iPhone simulator build | Verified | [record] GitHub's run on `23e6289`: compiled unsigned, opened in the simulator of a Mac with an Apple chip | Failed on the Intel Mac while installing libraries |
| Signed iPhone build, TestFlight | Blocked externally | `RELEASE.md:24-31` | Apple developer account |
| iPhone pictures | Partial | `STORE_LISTING.md` | [project] The simulator on GitHub has letters now; the pictures in the store's size are still to be taken |
| Texts, keywords, release notes, walkthrough, privacy and rating drafts | Built, not verified | `STORE_LISTING.md` | |
| Android pictures from the real app | Verified | [run] six files in `assets/store/android`, made by `.maestro/extra/store*.yaml` | Taken before the last changes to the screens; take them again |
| Six public pages | Partial | `site/`: privacy, terms, guidelines, support, delete-account, child-safety | 11 kinds of facts only the owner has (`site/README.md`), a lawyer, a host |

## 31 to 33. Costs, documents, progress

| Requirement | Status | Evidence | What is missing |
|---|---|---|---|
| Costs for 100 to 100,000 people, all items | Built, not verified | `OPERATING_COSTS.md`, recalculated from two reviews | I didn't check the prices |
| All 20 documents | Verified | [run] all exist | |
| README topics | Verified | [run] read: `README.md`, "Go on with the work" | |
| PROGRESS topics | Verified | [run] read at `1a858ce`: state, phases, open work and who has it | It says that no engineering is under way; to be rewritten at the end of the present round |
| Decisions | Verified | [run] read: `DECISIONS.md`, 32 entries | |

## Changed from the brief

Every change now has a line in [DECISIONS.md](DECISIONS.md) or was undone.

| Change | Where |
|---|---|
| Archive transition left out; address can't be changed in the app | Both built |
| "Quiet" instead of notification preferences for a person | 19 |
| No guardian features from 13 to 17 | 20 |
| Hand-written database types | 21 |
| Archive shows every opened letter; "Put away"; sealed letters found by name only | 22 |
| Characters counted as code points | 23 |
| Invitation link without a web address | 24 |
| No field for paid collections | 25 |
| Reminder text; drafts save by themselves | 26 |
| Questions also stand on Home | 30 |
| Moderation from the command line | 31 |
| Opening takes 2.4 s, sealing 3 s | 32 |
| Prompts for questions only; fixed periods instead of dates | Notes have their own beginnings; one's own months can be chosen |
