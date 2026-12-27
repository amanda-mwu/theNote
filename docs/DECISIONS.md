# Decisions

| # | Decision | Why |
|---|---|---|
| 1 | Expo SDK 58 with Expo Router, one package at the repository root | Current stable release, native builds on both systems, simplest layout |
| 2 | Supabase, with every write in a database function | Permission and duplicate rules sit in one transaction and cannot be skipped by a modified app |
| 3 | Notes and questions share one `letters` table with a `kind`; the answer is a separate row keyed by the question | Same rules and styling; the key makes a second answer impossible |
| 4 | The client-made letter id is the idempotency key | No separate operations table to keep in step |
| 5 | Per-person mailbox rows hold opened, favourite, archived, later | A sender has no row to read, so private state cannot leak |
| 6 | Unknown, declined and blocked requests all look pending | Prevents account discovery and spares feelings |
| 7 | Note IDs (`NOTE-7K3P9M`) for adults only; minors connect by invitation code | No unsolicited adult contact with minors |
| 8 | Age 12 needs a guardian who enrols the child's email after verified consent | No child data is collected before consent |
| 9 | Birth month only, then only the age band and next change date are kept | Data minimisation |
| 10 | Deleting an account removes everything that person wrote, for both people | Clear, and strongest for privacy; stated before confirming |
| 11 | Drafts stay on the device; no push notifications, only an optional local daily reminder | Less data collected, no pressure |
| 12 | Archive search normalises text and scans the encrypted local database | Works for every language including those without spaces; performance is measured at 10,000 items |
| 13 | QR codes carry an invitation link; the phone's own camera reads them | No camera permission needed |
| 14 | Age 12 stays fully built but unusable in production until a live consent provider is configured | The server accepts only live consent there; the owner decides when to open it |
| 15 | Store age signals may only lower an age band | State laws require using them; a signal must never unlock more |
| 16 | A child's side enters a pairing code the guardian tells them in person | A name and a partly hidden address can be imitated by a stranger |
| 17 | A keyed hash of a locked child's address is kept for 12 months after leaving | Otherwise deleting the account lifts the age lock. **The owner should confirm the period before age 12 opens** |
| 18 | Cloudflare Turnstile as CAPTCHA, optional through configuration | Slows down testing addresses for accounts; needed before launch on the hosted server |
| 19 | "Quiet" is the only setting per person about notices. Their notes wait in a section of their own on Notes, and what they sent makes no dot and does not go first under "Answered" | The app sends no notice about any person, so there is nothing else to mute |
| 20 | Guardians have no controls from 13 on. The child is told beforehand | At 13 the law no longer asks for consent; watching a teenager's private letters would break the promise. The brief left it open ("when appropriate") |
| 21 | Database types are written by hand and checked against the server by tests | Few functions, one small file; generated types describe tables the app may not touch |
| 22 | The Archive opens on what was put away; "All correspondence" beside it holds and searches everything. Search finds a sealed letter by name, never by its text | Owner's decision, 2026-12-24. Nothing gets lost, and a search result can't spoil a letter |
| 23 | Length limits count code points | The same on phone and server. A combined emoji counts as several characters |
| 24 | Invitations travel as a code; the link is an extra | `thenote://` isn't tappable in many chat apps, and a web link needs a domain. Add the page with the first hosted server |
| 25 | No paid collections are prepared in code | Nothing is sold. A catalogue entry and one ownership check are enough when that day comes; an unused field would only mislead |
| 26 | Drafts save themselves, without a button. The reminder never says that a letter waits | Nothing to forget; the phone can't be sure |
| 27 | Letters are not end-to-end encrypted in the alpha, the beta and the first public release | [E2EE_ASSESSMENT.md](E2EE_ASSESSMENT.md): it would cost people their letters when they lose phone and key, and months of work. The app says so openly |
| 28 | The pilot runs on its own plain server with a filtered door, not on the development server | That one opens its database to the network with a known password |
| 29 | No analytics and no crash reporting service | Nothing in the app collects them; adding one changes the privacy forms |
| 30 | The first page is called Notes and holds received notes only. Questions and answers have a page of their own | Owner's decision, 2026-12-24, as in the first brief. New answers: see 47 |
| 31 | Moderation is done from the command line | The brief allows any workflow, and a web console would be one more door to guard |
| 32 | Opening a letter takes 2.4 seconds and sealing one 3, more than the 200 to 550 ms of a single movement | They are the heart of the app, made of short steps; one tap ends them and reduced motion skips them |
| 33 | Text only, for good; artwork ships with the app | Owner's decision. Keeps storage at $0, and leaves nothing to moderate in pictures |
| 34 | $0 a month until demand is measured, no automatic upgrade. A paid database plan is a recommendation in public, not a rule | Owner's decision. What must be paid, and from which point, is in [OPERATING_COSTS.md](OPERATING_COSTS.md) |
| 35 | The private pilot takes invited adults only | Owner's decision. The audience of 12 to 35 is unchanged |
| 36 | A lost mailbox is answered with a one-time recovery code that starts to work after 7 days, and nothing weaker | Compared: **recovery code** (built: only its owner has it, and the wait and the notice on Notes expose one a thief made); **trusted device** (left out: a stolen, signed-in phone could take the account for good); **moving to a new address** (existed: needs both mailboxes); **export** (existed: saves the letters, not the account) |
| 37 | Support gives no account back by hand. Without a working code and without the mailbox there is no way back | Owner's decision. No proof is known that an impostor can't give as well; the app says so |
| 38 | Backups are encrypted, kept 7 days in both places, and run daily through Windows once the owner switches it on | Longer would break the promise that deleted letters leave the backups after 7 days |
| 39 | The pilot has its own certificate authority, which only the test app trusts | A home address can't get a public certificate; switching the check off was never an option |
| 40 | Used sign-in tokens stay 90 days | They reveal a copied sign-in. Costs about 27 KB a person for each hour of daily use |
| 41 | The owner made the repository public for the tests around 2026-12-24; it goes back to private when they are done | Standard machines at GitHub, also Macs, are free for public repositories. The history and everything published was searched for secrets and personal data. Phone runs of commits older than `45ba746` (2026-12-24, 09:17 Pacific) may never be started again with "Re-run" once it is private: for 30 days that starts the phone job without asking, at up to $9.02 for an iPhone run and $0.69 for an Android run. Newer ones ask GitHub first ([RELEASE.md](RELEASE.md)) |
| 42 | Signing out takes the session off the phone first and tells the server afterwards | The library's own way waits for the network, up to half a minute, and then ends whatever session is there by then |
| 43 | The app gives each letter a stamp that suits its paper. Nobody chooses, collects or earns one; the letter keeps it | Owner's decision, 2026-12-24. Thinking of someone needs no reward. Collected stamps and giving days were deleted, older letters keep their stamp |
| 44 | Android 7, 9 and 10 forbid screenshots in the app; all other versions and the iPhone allow them | Android 7 takes the switcher's picture before the app hears of it, and so do 9 and 10 for a swipe. Only the ban hides that picture. The owner approved it for Android 7, only where technically necessary; 9 and 10 follow the same rule |
| 45 | Android 7 stays the lowest version. Recommendation: keep it for now | It costs one more version to check before each release. Dropping it would remove one condition, a comment and a line of a test, and shut out about 0.3 % of devices (public figures based on Statcounter, October 2026). Changing it is the owner's decision |
| 46 | Android's sampled memory checks (GWP-ASan) are off, on every phone | On a virtual Android 14 phone the app ended at its start once in 80 starts: the check and the JavaScript engine do not get along ([Hermes issue 2225](https://github.com/meta/hermes/issues/2225), open). Seen on x86_64 only, not on arm64; no real phone was tried. Goes when React Native ships a corrected Hermes |
| 47 | Each question with its answer stands once, under one of three tabs. New answers wait sealed under "Answered"; nothing switches the tab by itself | Owner's decision, 2026-12-25. The envelope on top and the question below looked like two things |
| 48 | A small still dot on Notes, on Questions and on "For you" and "Answered" says that something there is unopened. No number, no sound, no push. None for people who are quiet or blocked, nor for notes and questions put away unopened | Owner's decision, 2026-12-25. It says that something is there, not how much or how long, and asks for nothing. What was put away is not on those pages, so a dot would lead nowhere |
| 49 | A mailbox for the home screen says whether something is unopened and of which kind, in two sizes and six colors. A tap opens the app, never a letter. No number, name or text, no lock screen version | The app works out one small record with the same question as the dots; the widget only draws it. The record has to lie outside the encrypted database, so it holds only fixed words ([WIDGET.md](WIDGET.md)) |
| 50 | With the app closed, Android looks for letters about every 4 hours, only while the mailbox is on the home screen and never for children. The iPhone does not | No push, no notification, $0. More often would cost battery and sign-in records on the server. A look counts as use, and a child's account ends after a year without use. The iPhone would need push and a paid Apple account |
| 51 | On Android the newest address an app is opened with counts (`plugins/newest-address.js`) | When Android had ended the app in the background, it came back with the address of its first start: a tap on the widget or an invitation link led to the wrong page |
