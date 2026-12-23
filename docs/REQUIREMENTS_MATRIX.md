# Requirements matrix

An independent comparison of the app with the owner's original brief, made 2026-12-23 on commit `8c54e57`
and brought up to date the same day on `a97e699`. Section numbers are those of the brief.

| Status | Means |
|---|---|
| Verified | A check that can fail covers it, or reading or looking is enough to settle it; then the row says "read", "counted" or "looked at". **[run]**: I ran it, read it or looked at it on this commit. **[record]**: the check exists, but I didn't run it. Its result comes from the project's own run of the same code that day, or from [QA_RESULTS.md](QA_RESULTS.md), which describes an older build |
| Built, not verified | In the code, which I read. No check covers it, or nobody has looked at it on a phone since |
| Partial | Some of it is missing or was simplified |
| Missing | Not there |
| Blocked externally | Needs the named account, money, lawyer or hardware |
| Deferred by decision | Left out on purpose; the place that says so is named |

What I ran: the app tests, file by file (522 passed, 0 skipped, no server), and `npm audit`.
What I didn't run, with the results the project gives: typecheck and lint (clean), live tests (16 of 16), database tests (205 of 205), script tests
(10 of 10), configuration (20 of 20). Phone journeys 01 to 10 passed on a build made shortly before the last small fixes and have to be repeated on the
final build. "journey 03" means `.maestro/03-…yaml`. Of the rows that were Verified before, about ten were checked again, and all line numbers.
Paths without a folder are in `src/`; `db/`, `data/`, `screens/`, `domain/` followed by `.test` are in `tests/`. `0500:54` means
`supabase/migrations/20261223000500_…sql`, line 54.

## 6. Architecture

| Requirement | Status | Evidence | What is missing |
|---|---|---|---|
| Expo, React Native, Expo Router, one package manager | Verified | [record] typecheck and lint clean; [run] read: `package.json`, one `package-lock.json` | |
| TypeScript strict | Verified | [record] `npm run typecheck`; [run] read: `tsconfig.json` | |
| Supabase, Postgres, email-code sign-in | Verified | [record] `data/live.test.ts:166-508` | |
| Row-level security, server functions | Verified | [record] `db/access.test.mjs:47,60,164`; `0200:652` | |
| Encrypted SQLite, system key store | Verified | [run] `data/device.test.ts:90-202`; [record] file read on a virtual phone | iPhone not checked |
| Full-text search | Deferred by decision | `app.config.ts:143` has FTS off; DECISIONS 12: scan of normalised text | |
| State split: server, stored, screen | Built, not verified | `data/scope.ts`, `state/`, zustand | |
| Animations on the native thread, own vector art | Built, not verified | Reanimated in `ui/components/`, `art/*.tsx` | |
| Local, staging and production settings | Verified | [run] `data/device.test.ts:444-461`; `eas.json:5-25` ("preview" is staging) | A staging server needs an account |
| `.env.example`, no server key in the app | Verified | [run] `data/device.test.ts:414` refuses secret keys | |

## 7 and 8. Look and brand

| Requirement | Status | Evidence | What is missing |
|---|---|---|---|
| Eight palette colours exactly as given | Verified | [run] read against the brief: `ui/theme/palette.ts:2-11` | |
| Complete dark palette | Verified | [run] every text, outline and paper measured in both, `domain/contrast.test.ts:27-59`; `screens/settings/switches.test.tsx:100` | |
| Serif headings, sans body, handwriting sparingly | Built, not verified | Fraunces, Nunito Sans, Caveat (open licences), `ui/theme/typography.ts` | |
| Spacing, corners, shadows as tokens | Verified | [run] read: `ui/theme/tokens.ts:1-45` | |
| App icon: folded envelope, diagonal fold, flower seal | Verified | [run] looked at `assets/images/icon.png`: envelope, diagonal fold, flower | Looked at as a file, not on a home screen |
| Android adaptive and one-colour icon | Built, not verified | `assets/images/adaptive-*.png`; [run] looked at the coloured one | The one-colour version is white on nothing; it has to be seen on a phone with themed icons |
| iPhone icons | Built, not verified | `assets/images/icon*.png` | Never seen on an iPhone |
| Splash, light and dark | Built, not verified | `assets/images/splash*.png`; [run] looked at both files | No record of how they look while the app starts |
| Brand mark | Built, not verified | `art/BrandMark.tsx` | |
| Empty-state illustrations | Built, not verified | `art/Illustration.tsx`, used by every `EmptyState` | |
| Envelopes, stamps, seals, paper details, navigation icons | Built, not verified | `art/EnvelopeParts.tsx`, `StampArt.tsx`, `SealArt.tsx`, `StationeryArt.tsx`, `Icon.tsx` | |
| Store graphics | Verified | [run] looked at `assets/store/feature-graphic.png`; the 6 Android pictures: see 30 | |
| No placeholders, emoji icons or foreign artwork | Verified | [run] search of `src`, `site`, `scripts`: no TODO, lorem or "coming soon" in the app | Marked gaps in `site/` wait for the owner |
| Taglines | Verified | [run] `app/(start)/welcome.tsx:85`, `screens/start/arriving.test.tsx:48`; `site/index.html`, `STORE_LISTING.md` | |

## 9. Navigation

| Requirement | Status | Evidence | What is missing |
|---|---|---|---|
| Home, Questions, Archive, People | Verified | [record] journeys 02, 03, 06; `app/(tabs)/_layout.tsx` | |
| Prominent Write button | Verified | [record] journey 02; `app/(tabs)/_layout.tsx:71` | |
| Way to profile, settings, stamp book, personalisation, privacy, help | Built, not verified | `app/settings/index.tsx`, `app/(tabs)/index.tsx:129-130`; [record] journeys 05, 07, 08 and 10 tap Settings, Notifications, Family and the stamp book | No journey taps Personalize or Help |
| Android back | Verified | [record] journey 03; `ui/useHardwareBack.ts` | |
| Keyboard and safe areas | Built, not verified | `ui/components/Screen.tsx:36`, `Overlays.tsx:54` | |
| Small phones, 200% text | Verified | [record] photographed; [run] `domain/typography.test.ts:22` | |
| Large phones, tablets, rotation | Built, not verified | `app.config.ts:50,57`, width limit in `tokens.ts:18` | Nobody has looked at them |

## 10. First start and sign-in

| Requirement | Status | Evidence | What is missing |
|---|---|---|---|
| Three intro pages with the given words | Verified | [run] `screens/start/arriving.test.tsx:48` turns the pages; words read against the brief, `welcome.tsx:15-19`; [record] journey 01 | |
| Skip | Verified | [record] journey 01; `welcome.tsx:73` | |
| Create account, sign in, code, stay signed in | Verified | [record] journey 01; [run] `data/device.test.ts:231-314`, `runtime.test.ts:20-49` | |
| Never tells whether an address has an account | Verified | [record] `data/live.test.ts:292` | The sign-in service itself can be probed (SECURITY, finding 7) |
| Account recovery with a code | Verified | [run] a new sign-in brings everything back, `data/sync.test.ts:16` | |
| Recovery when the mailbox is lost | Partial | The address can be changed in time, with a code from both mailboxes: `app/settings/email.tsx`; [run] `screens/settings/email.test.tsx:29-69`, `data/device.test.ts:322`; [record] `data/live.test.ts:436` | Once the mailbox is lost, only a person can help. How that person checks who is asking is for the owner to decide |
| Sign out | Verified | [run] `data/runtime.test.ts:121-156` | |
| Terms, also after a change | Verified | [record] `data/live.test.ts:321`; `app/terms.tsx` | |
| Privacy policy before joining | Built, not verified | `app/(start)/profile.tsx:137-145`: the links are always there | They open only when the build has a website address. The pilot serves the pages itself |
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
| Invitation link | Partial | [record] journey 06; [run] the shared text begins with the code and works without the link, `screens/people/together.test.tsx:37-51`; DECISIONS 24 | Only `thenote://`. A web link needs a domain; the page for it can be built now |
| QR code (first brief) | Built, not verified | `features/people/InvitationCard.tsx:89`; DECISIONS 13 | Nobody has scanned it. A test that decodes the picture would do for a start |
| Both accept | Verified | [record] `db/people.test.mjs:141`; journey 06 | |
| Pending list, take back, decline | Verified | [record] `db/people.test.mjs:49,74` | |
| Remove, block, unblock | Verified | [record] `db/people.test.mjs:181`; journey 06 | |
| Report a person, also from a request | Verified | [record] `db/people.test.mjs:229` | |
| Address never shown in a search | Verified | [record] `db/people.test.mjs:14` | |
| Labels: Partner, Friend, Best friend, Parent, Child, Sibling, Family, Someone special, Custom | Verified | [record] `db/people.test.mjs:158`, `parity.test.mjs:21`; `domain/catalog.ts:50-59` | |
| Private nickname | Verified | [run] `data/outbox.test.ts:437`, `screens/people/together.test.tsx:123`; [record] `data/live.test.ts:197` | |
| Paper for that person | Built, not verified | `features/people/PrivateDetails.tsx`, page `just-for-you/[id].tsx`; saving: [record] `db/people.test.mjs:158` | No test or journey taps it |
| Colour for that person | Built, not verified | `PrivateDetails.tsx`, six colours; [run] all can be read, `domain/contrast.test.ts:59`; saving: [record] `data/live.test.ts:197` | No test or journey taps it |
| Favourite person | Built, not verified | `PrivateDetails.tsx`; saving: [record] `db/people.test.mjs:158` | No test or journey taps it |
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
| Filter by person | Built, not verified | `app/(tabs)/index.tsx:153-161` | No test taps it |
| Settings, stamp book | Verified | [record] journeys 07 and 08; `app/(tabs)/index.tsx:129-130` | |
| No loud unread counter | Verified | [run] read: the only number is the count of one's own drafts, `app/(tabs)/index.tsx:149` | |
| Empty text, action without people | Verified | [record] journey 01; `app/(tabs)/index.tsx:108-116` | |
| Hundreds of letters | Verified | [record] 10,000 on a virtual phone; [run] `data/hooks.test.tsx:41` | |
| Offline and server error | Built, not verified | `features/letters/status.tsx`; [run] state logic only, `data/runtime.test.ts:27,38` | No test looks at the banner or the error page |

## 13. Notes

| Requirement | Status | Evidence | What is missing |
|---|---|---|---|
| Choose the person | Verified | [record] journey 02 | |
| Choose paper, envelope, stamp, seal | Built, not verified | `app/write.tsx:214`, `features/write/EnvelopeChoices.tsx`; [run] favourite paper and envelope reach the letter, `screens/settings/switches.test.tsx:161`; [record] `db/letters.test.mjs:15` | No test chooses envelope, stamp or seal while writing |
| Preview | Built, not verified | `app/write.tsx:165`, "Read it once more" | No test taps it |
| Save and edit a draft | Verified | [run] `data/hooks.test.tsx:261`, `screens/letters/write.test.tsx:76` | Saves by itself; there is no "Save draft" button |
| Confirm person and content | Verified | [run] `screens/letters/write.test.tsx:41`; `write.tsx:173` | |
| 1,500 characters | Verified | [run] `domain/domain.test.ts:36`; [record] `db/parity.test.mjs:89`; DECISIONS 23 | Counts code points: a family emoji counts as up to seven |
| Emoji, several lines, other scripts | Verified | [run] `domain/domain.test.ts:41`, `data/search.test.ts:49,54` | |
| Count only near the limit | Verified | [run] `domain/domain.test.ts:50` | |
| An idea never replaces typed words | Verified | [run] `screens/letters/write.test.tsx:92` | |
| Fold, put in envelope, seal, stamp | Built, not verified | `ui/components/EnvelopeSealing.tsx`; [run] only the sign of success at its end, `screens/letters/sending.test.tsx:28` | The steps themselves have no test |
| "Tucked away for …" only after the server accepted | Verified | [run] `write.test.tsx:41-57`, `data/outbox.test.ts:23` | |
| Shows an earned stamp | Verified | [run] `screens/settings/switches.test.tsx:129`; [record] `data/live.test.ts:184` | |
| No double sending | Verified | [run] `write.test.tsx:41`, `data/outbox.test.ts:34-81`; [record] `db/concurrency.test.mjs:15` | |
| Envelope opens, paper and text appear | Verified | [run] `screens/letters/letter.test.tsx:46`, `opening.test.tsx:63-131`; [record] journey 02 | |
| Favourite | Verified | [record] journey 08; saving: [run] `data/outbox.test.ts:389-429` | |
| Archive ("Put away") | Verified | [run] `screens/letters/letter.test.tsx:67-85`; [record] journey 08 | |
| Report the letter | Verified | [record] `db/safety.test.mjs:19`; `app/report.tsx` | |
| No reply field; a separate "Write a note of your own" | Verified | [run] read: `app/letter/[id].tsx:180` is the only way on | |
| Sender learns nothing | Verified | [run] `letter.test.tsx:33`; [record] `db/letters.test.mjs:102`, `promise.test.mjs:67` | |

## 14. Questions and answers

| Requirement | Status | Evidence | What is missing |
|---|---|---|---|
| Person, paper, stamp, preview, draft, send | Verified | [record] journey 03; [run] `write.test.tsx:84` | |
| 400 characters | Verified | [run] `domain/domain.test.ts:45`; [record] `db/letters.test.mjs:28` | |
| Received, sent, answered lists | Built, not verified | `app/(tabs)/questions.tsx`; [run] "Answered", `screens/letters/lists.test.tsx:114`; [record] "For you", journey 09 | Nothing taps "Asked" |
| Kept for later | Verified | [record] journey 09, `db/letters.test.mjs:134`; `app/letter/[id].tsx:173` | The filter for it on Questions is not tapped |
| Drafts | Verified | [run] only drafts of questions, `screens/letters/gentle.test.tsx:92` | |
| Unfinished answer saved privately, continued later | Verified | [record] journey 03; [run] `kept-words.test.tsx:102` | |
| Draft survives a lost question or another phone's answer | Verified | [run] `lost-words.test.tsx:69-82`, `outbox.test.ts:339-356` | |
| Send the answer once | Verified | [run] `letter.test.tsx:121`, `outbox.test.ts:328`; [record] `db/letters.test.mjs:79` | |
| Archive a question | Built, not verified | `features/letters/LetterMenu.tsx`: the same "Put away" as for notes, in the menu | Tested for notes only |
| "Take all the time you need." | Verified | [run] read: `app/letter/[id].tsx:167` | |
| No waiting time, reminder, or hint for the sender | Verified | [record] `db/promise.test.mjs:67`; [run] `letter.test.tsx:33` | |
| Question and answer stay together, for both | Verified | [record] `data/live.test.ts:184`, journey 09 | |
| Question looks different from answer | Built, not verified | `features/letters/LetterText.tsx` | |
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
| Clear empty result | Built, not verified | `app/(tabs)/archive.tsx:75` | No test searches in vain |
| No search history | Verified | [run] read: the words live only in the screen's state, `archive.tsx:24` | |
| Reopen | Built, not verified | `app/letter/[id].tsx`; [record] journey 08 finds the letter | The journey doesn't tap it |
| Restore | Built, not verified | "Take it out again", `features/letters/LetterMenu.tsx`; [run] Undo, `screens/letters/letter.test.tsx:85` | The menu entry has no test |
| Add and remove favourite | Verified | [run] `outbox.test.ts:389-429` | |
| Delete one's own copy, explained | Verified | [run] `letter.test.tsx:96`, `sync.test.ts:69` | |
| Back to the same results | Built, not verified | The tab stays open, `archive.tsx:16` | No test goes there and back |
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
| Use an earned stamp, keep a favourite | Built, not verified | `app/stamps.tsx:42`, `app/personalize.tsx:59` | |
| Album, outlines of locked stamps, kind words | Verified | [run] `screens/letters/gentle.test.tsx:153-162`; read: `features/stamps/AlbumPage.tsx` | |
| Celebration, can be switched off | Verified | [run] `screens/settings/switches.test.tsx:128-135` | |
| Papers: Meadow, Sunset, Midnight, Sunday Morning, Little Garden, Cloud Nine | Verified | [run] names read, `domain/catalog.ts:5-12`; each measured, `domain/contrast.test.ts:27-42` | Their drawings: see 7 |
| Each: paper colour, envelope colours, accent, detail | Built, not verified | `ui/theme/stationery.ts:38-102`; the envelope's shape is chosen apart | |
| Each: readable text | Verified | [run] `domain/contrast.test.ts:27-66`, light and dark, envelopes too | |
| No purchases | Verified | [run] read: no store or payment package in `package.json` | |
| Ready for paid collections without rebuilding | Deferred by decision | DECISIONS 25: nothing prepared in code. Plan in `PRODUCT.md:63` | Only stamps have an owner check on the server |

## 17. Animations

| Requirement | Status | Evidence | What is missing |
|---|---|---|---|
| Envelope opening and letter reveal | Verified | [run] `screens/letters/opening.test.tsx:63-131`; `ui/components/EnvelopeOpening.tsx`, 2.36 s in all | How smooth it is was not measured |
| Folding, seal, stamp | Built, not verified | `EnvelopeSealing.tsx`, 3 s in all | Only its end is tested, `screens/letters/sending.test.tsx:28` |
| Favourite | Built, not verified | `Celebrate.tsx:85` | |
| Collectible | Verified | [run] `screens/settings/switches.test.tsx:128-135`; `Celebrate.tsx` | |
| Archive transition | Verified | [run] `screens/letters/letter.test.tsx:85`; [record] journey 08; `ui/components/PutAway.tsx` | The movement itself was read, not looked at |
| Button feedback | Built, not verified | Colour change in `Button.tsx:52`, slight shrink of cards in `LetterCard.tsx` | |
| Loading | Built, not verified | `States.tsx:65` | |
| 200 to 550 ms, skippable | Built, not verified | `tokens.ts`; the long ones are made of short steps. [run] a second tap ends the opening, `opening.test.tsx:110` | The tap that ends the sealing has no test. Petals drift for 1.1 s |
| Reduced motion, animations off, vibration off | Verified | [run] `screens/settings/switches.test.tsx:108,118`, `opening.test.tsx:123` | |
| Interrupted | Built, not verified | [run] opening: `screens/letters/opening.test.tsx:91-110` | Sealing has no such test |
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
| Made-up seed people only | Verified | [record] `db/security.test.mjs:665`; `seed.sql` | |

## 21. Security and privacy

| Requirement | Status | Evidence | What is missing |
|---|---|---|---|
| Least rights, closed by default | Verified | [record] `db/access.test.mjs:35-97` | |
| Session expiry and revocation | Verified | [record] `data/live.test.ts:307`, `db/access.test.mjs:104-129` | |
| Safe recovery | Verified | [record] `db/security.test.mjs:49-181` | See "mailbox is lost" in 10 |
| Input checks, limits | Verified | [record] `db/letters.test.mjs:28-46,196`, `concurrency.test.mjs:92` | |
| Encryption on the way | Blocked externally | Production refuses plain http: [run] `device.test.ts:414` | Hosted server |
| Errors and logs without private text | Verified | [run] `device.test.ts:499`; [record] phone log read | |
| Dependency review | Verified | [run] `npm audit --omit=dev --audit-level=critical` passes: 24 entries, 2 high, none critical; the same in CI. Reviewed in SECURITY, "Libraries" | High ones don't stop CI |
| Export | Verified | [record] `data/live.test.ts:495`, `db/safety.test.mjs:275` | |
| Delete account | Verified | [record] `data/live.test.ts:495`, journey 05, `db/safety.test.mjs:294` | |
| Backup and restore | Verified | [record] practised with made-up data on the local server, `RECOVERY.md`; `scripts/restore-check.mjs`, script tests | Hosted: not yet. I didn't repeat the exercise |
| No trackers, no claim of end-to-end encryption | Verified | [run] read: `package.json`; `app/settings/privacy.tsx`, `site/index.html` say it plainly | |
| Block, report, disconnect, manage privacy | Verified | [record] `db/people.test.mjs`, `safety.test.mjs`; journey 06 | |
| Contact support | Built, not verified | `app/help.tsx` | Needs the owner's address in the build |
| Letter hidden in the app switcher | Built, not verified | [run] the cover, `screens/settings/switches.test.tsx:214`; `plugins/private-recents.js` for Android 13 and newer | Nobody has looked at the switcher; older Android may still show the letter. Not asked for in the brief |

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
| 12: parent pauses sending | Verified | [run] `write.test.tsx:103`; [record] `db/family.test.mjs:116` | |
| 12: take back permission, export, delete, release | Verified | [run] `screens/settings/release.test.tsx`; [record] `data/live.test.ts:356`, `db/family.test.mjs:130-268` | |
| 12: safety lessons | Verified | [record] journey 10; `features/start/SafetyPoints.tsx` | The reminder before the first letter, `app/write.tsx:176`, has no test |
| 12: child reports without the parent | Verified | [record] `db/family.test.mjs:130` | |
| 12: warned before control ends at 13 | Verified | [run] `screens/settings/email.test.tsx:76`; `app/settings/account.tsx:91-94` | Stands in Account; nothing calls the child there |
| 13 to 17: no Note ID, invitation only | Verified | [run] `people.test.tsx:48`; [record] `db/account.test.mjs:64` | |
| 13 to 17: told when someone is an adult, asked first | Verified | [run] `invite.test.tsx:48`, `people.test.tsx:56`; [record] `db/security.test.mjs:762` | |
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
| Duties before launch | Blocked externally | `MODERATION.md:81` | People, and registration with NCMEC |

## 24. Settings

| Requirement | Status | Evidence | What is missing |
|---|---|---|---|
| Name, avatar | Built, not verified | `app/settings/account.tsx:51`; server: [record] `db/account.test.mjs:84` | No test saves them on the screen |
| Note ID: copy, share, replace, switch off | Built, not verified | `features/settings/NoteIdSection.tsx`; [run] switching off, `screens/settings/switches.test.tsx:145` | Copy, share and replace have no screen test |
| Email | Verified | [run] `screens/settings/email.test.tsx:29-69`; [record] `data/live.test.ts:436`, `db/security.test.mjs:156` | |
| Recovery | Verified | [run] read: `app/settings/account.tsx:72-79` | |
| Devices: see, sign out one or all | Verified | [record] `db/account.test.mjs:110`; `devices.tsx` | |
| Sign out, says what would be lost | Verified | [run] `screens/settings/data.test.tsx:85` | |
| Delete account | Verified | [run] `data.test.tsx:20`; [record] journey 05 | |
| Light, dark, system | Verified | [run] `screens/settings/switches.test.tsx:100`; [record] both photographed | |
| Paper, envelope, stamp, seal | Built, not verified | `app/personalize.tsx`; [run] paper and envelope, `screens/settings/switches.test.tsx:161` | Stamp and seal have no test |
| Animations, vibration, celebrations | Verified | [run] `screens/settings/switches.test.tsx:108-135` | |
| Who can reach you | Verified | [run] `screens/settings/switches.test.tsx:145`; `app/settings/privacy.tsx` | |
| Invitations | Built, not verified | Leads to People, `privacy.tsx:40` | |
| Blocked people | Built, not verified | `settings/blocked.tsx` | |
| Privacy policy, terms, guidelines | Built, not verified | `SiteRow` in `parts.tsx`: web pages | Without a website address the row only says so. The pilot serves the pages itself |
| Export, delete | Verified | [run] deletion, `screens/settings/data.test.tsx:20`; [record] `data/live.test.ts:495` | |
| Reminder and time | Verified | [record] journey 07 | |
| Notifications: single people | Verified | [run] a link to People, `screens/settings/email.test.tsx:85`; `app/settings/notifications.tsx:120-125`; DECISIONS 19 | |
| Text size | Built, not verified | Follows the phone, `settings/accessibility.tsx:30` | |
| Reduce motion | Verified | [run] `screens/settings/switches.test.tsx:108`; `app/settings/accessibility.tsx` | |
| Contrast | Verified | [run] `domain/contrast.test.ts:27-66`; explained in `app/settings/accessibility.tsx` | There is no switch for more contrast |
| Family: guardians, people, sending, permission, child account | Verified | [run] `pairing.test.tsx`, `release.test.tsx`, `data.test.tsx:53`; `app/family/` | |
| Help, questions, report a problem, version | Built, not verified | `app/help.tsx`, `features/help/AppVersion.tsx` | |

## 25. Accessibility

| Requirement | Status | Evidence | What is missing |
|---|---|---|---|
| Names for screen readers | Verified | [run] the screen tests find controls by them | Only for the screens with tests |
| Order of focus, listening to it | Built, not verified | [run] words stay hidden from a screen reader until they can be read, `screens/letters/opening.test.tsx:63,78` | Nobody has listened to TalkBack or VoiceOver. TalkBack works on a virtual phone |
| Touch size 48 | Built, not verified | `tokens.ts:15` | |
| Text to 200% | Verified | [run] `domain/typography.test.ts:22`; [record] photographed | Large titles stop growing at 1.5 to 1.8 times, tab names at 1.1 |
| Strong contrast on every paper | Verified | [run] `domain/contrast.test.ts:27-66` | |
| Not by colour alone | Built, not verified | Ticks and words, `Pickers.tsx`, `LetterCard.tsx` | |
| Errors read out | Built, not verified | `ui/components/Field.tsx` | |
| External keyboard | Built, not verified | Focus ring in `Tap.tsx` | |
| Slow connection | Built, not verified | [run] logic only, `runtime.test.ts:135` | |
| Long names, long notes | Built, not verified | – | No record of either |
| iPhone | Built, not verified | `.github/workflows/ios.yml`; [record] on `8c54e57` it compiled and opened in the simulator | The result for this commit is not known yet; the app was never used on iOS |

## 26. Visual review

| Requirement | Status | Evidence | What is missing |
|---|---|---|---|
| Running app looked at, one refinement round | Verified | [record] `AGENT_REVIEWS.md`, "Visual refinement" | |
| Every primary screen | Partial | `.maestro/extra/gallery-*.yaml`, `scripts/gallery.mjs` | The pictures are not in this commit. The flows leave out the pages for a paused account and for missing permission, terms, "Just for you", writing in practice and a refused letter |
| Dead links, idle controls | Verified | [run] read: every row in settings and help leads somewhere or says why not | |

## 27. Required tests

| Requirement | Status | Evidence | What is missing |
|---|---|---|---|
| 1 Partners | Verified | [record] journeys 02, 06 and 08 | |
| 2 Question | Verified | [record] journey 09, `data/live.test.ts:184` | |
| 3 Parent and child | Partial | [record] journey 10: permission, joining, no Note ID, pause; server side: `data/live.test.ts:356`, `db/family.test.mjs:64,130` | Not on a phone: the parent's letter, the child opening it and putting it away, taking permission back |
| 4 Friends and a stamp | Partial | [record] journey 08, `data/live.test.ts:184`; [run] the new stamp after sending, `screens/settings/switches.test.tsx:129` | The journey opens the stamp book but checks only the count of days, not that the Paper Crane is there |
| 5 New device | Verified | [record] journey 08 (letters and search), `data/live.test.ts:212` (letters, stamps, settings); [run] `data/integrity.test.ts:550` | |
| 6 Offline and once | Verified | [run] `outbox.test.ts:50-88`; [record] journey 04, `db/concurrency.test.mjs:15` | |
| 7 Blocking | Verified | [record] journey 06, `db/people.test.mjs:181`; [run] `outbox.test.ts:138` | |
| 8 Deletion | Verified | [record] journey 05, `db/safety.test.mjs:294`, `data/live.test.ts:495`; [run] `sync.test.ts:57` | |
| Wrong or old sign-in codes | Partial | [record] a wrong code, `data/live.test.ts:292`; [run] an expired one with a made-up reply, `screens/start/arriving.test.tsx:79` | No code older than 10 minutes was tried on the real server |
| Expired sessions | Verified | [record] `db/access.test.mjs:116`; [run] `runtime.test.ts:156-164` | |
| Same account twice | Verified | [record] `db/account.test.mjs:39`; `0300:210` | |
| Bad or old invitations | Verified | [record] `db/people.test.mjs:83` | |
| Two devices, two answers | Verified | [run] `two-devices.test.ts:22-48`; [record] `db/concurrency.test.mjs:34` | |
| Double tap | Verified | [run] `write.test.tsx:41`, `letter.test.tsx:121` | |
| Broken transactions, migration recovery | Verified | [run] `sync.test.ts:130-141` | |
| Midnight | Verified | [record] `db/letters.test.mjs:179` | |
| Direct calls, policies, isolation | Verified | [record] `db/access.test.mjs` | |
| False consent | Verified | [record] `db/family.test.mjs:157,205`; [run] `consent-webhook.test.ts:12` | |
| Failed sync | Verified | [run] `sync.test.ts:40` | |
| 10,000 letters | Verified | [run] `search.test.ts:187`; [record] `db/performance.test.mjs:28` | |
| Settings switches | Verified | [run] `screens/settings/switches.test.tsx:100-161` | Favourite stamp and seal: see 24 |

## 28 and 29. Code review and CI

| Requirement | Status | Evidence | What is missing |
|---|---|---|---|
| Independent code clean-up | Verified | [record] `AGENT_REVIEWS.md`, typecheck, lint; [run] app tests pass after it | |
| One source for limits, colours, errors, routes | Verified | [record] `db/parity.test.mjs`; `domain/`, `ui/theme/`, `ui/routes.ts` | |
| CI: install, types, lint, tests, config, bundles, database, secret scan | Built, not verified | `.github/workflows/ci.yml`; since the first audit also script tests, the pilot server, known weaknesses, and live tests that may not skip | I couldn't look at the runs from here |

## 30. Release

| Requirement | Status | Evidence | What is missing |
|---|---|---|---|
| Names, ids, versions, three build kinds | Built, not verified | `app.config.ts`, `eas.json` | |
| Installable Android build | Verified | [record] QA_RESULTS, `npm run build:android:test` | |
| Android App Bundle | Verified | [record] test variant builds | |
| Signed bundle | Blocked externally | `RELEASE.md` | Expo and Google accounts |
| iPhone simulator build | Verified | [record] GitHub's run on `8c54e57`: compiled unsigned, opened in the simulator | The run for this commit is not known yet |
| Signed iPhone build, TestFlight | Blocked externally | `RELEASE.md:24-31` | Apple developer account |
| iPhone pictures | Partial | `STORE_LISTING.md` | The simulator could take them, but the one on GitHub has no server with letters. Needs a Mac or the hosted server |
| Texts, keywords, release notes, walkthrough, privacy and rating drafts | Built, not verified | `STORE_LISTING.md` | |
| Android pictures from the real app | Verified | [run] six files in `assets/store/android`, made by `.maestro/extra/store*.yaml` | Taken before the last changes to the screens; take them again |
| Six public pages | Partial | `site/`: privacy, terms, guidelines, support, delete-account, child-safety | 11 kinds of facts only the owner has (`site/README.md`), a lawyer, a host |

## 31 to 33. Costs, documents, progress

| Requirement | Status | Evidence | What is missing |
|---|---|---|---|
| Costs for 100 to 100,000 people, all items | Built, not verified | `OPERATING_COSTS.md`, recalculated from two reviews | I didn't check the prices |
| All 20 documents | Verified | [run] all exist | |
| README topics | Verified | [run] read: `README.md`, "Go on with the work" | |
| PROGRESS topics | Partial | `PROGRESS.md` | No assignments. It sends the reader to `QA_RESULTS.md`, which describes an older build |
| Decisions | Verified | [run] read: `DECISIONS.md`, 29 entries | Three small ones are missing, see below |

## Changed from the brief without a line in DECISIONS.md

| Change | Sound? |
|---|---|
| Questions also stand on Home | Yes. One line would do |
| Moderation from the command line | Yes: the brief allows a workflow (`MODERATION.md`) |
| Opening takes 2.36 s, sealing 3 s | Yes: short steps, one tap ends them (`DESIGN_SYSTEM.md`) |

Settled since the first audit:

| Change | Now |
|---|---|
| Archive transition left out; address can't be changed in the app | Both built |
| "Quiet" instead of notification preferences for a person | DECISIONS 19, with a link under Notifications |
| No guardian features from 13 to 17 | DECISIONS 20 |
| Hand-written database types | DECISIONS 21, and a test of the replies |
| Archive shows every opened letter; "Put away"; sealed letters found by name only | DECISIONS 22 |
| Characters counted as code points | DECISIONS 23 |
| Invitation link without a web address | DECISIONS 24 |
| `collection` only in a comment | DECISIONS 25, comment removed |
| Reminder text; drafts save by themselves | DECISIONS 26 |
| Prompts for questions only; fixed periods instead of dates | Notes have their own beginnings; one's own months can be chosen |
