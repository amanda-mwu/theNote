# Test results

State of 2026-12-24, app code of commit `926f14c`. What changed in the app on 2026-12-25, 26 and 30 has sections of its own, just below. Local servers only, no real people, **no physical phone**.
How to repeat each check: [TESTING.md](TESTING.md). GitHub repeats the automated ones when code is pushed; its runs are under *Actions* in the repository.

## The pilot's new app over the old one, 2026-12-30
The owner's app for the pilot is built from `main` at `254f13c`, whose app code is that of `e7ac60d`. The upgrade was tried on a **separate trial server** with made-up people, first with the version before the merge (`1264622`),
then with the new one, and on virtual phones with Android 16. The owner's own server and data were not touched. No physical phone.

| Check | Result |
|---|---|
| Server started with the new version | A backup is made first, then the one new rule file is applied. Every table of accounts, sessions, letters, mailboxes, connections and preferences is the same as before, row for row (fingerprints compared); new is one empty table for the iPhone's keys |
| New app over the old one, without a connection, nothing uninstalled | Still signed in, no code asked. The dark theme, the draft and the sealed letter that had not been sent were there |
| Back online | The waiting letter went out by itself, and the server has it once. The older letter was found in the Archive |
| The mailbox | *Settings › Personalize* offers it, and Android shows its own page for adding it |
| The very file for the pilot over the one the owner has now | Same signature, installs over it, starts, both sizes of the mailbox are known to Android, no crash. Not signed in there: that needs the owner's server |

**Not run:** the owner's phones and server, and an app older than the one of 2026-12-26.

**The merged code at GitHub, 2026-12-30.** The app code is the same in all of these commits; after `254f13c` only tests, tools and documents changed.

| Check | Result |
|---|---|
| Types, lint, app, script, database and live tests, the pilot server (`ad48901`, run 52904441106) | Passed. The run before (`d01dda8`) did not get its local database started, reason not known; CI now tries that once more and says why |
| Ten Android journeys (`254f13c`, run 52896497738) | Passed |
| Nine iPhone journeys and what the app stores (`d01dda8`, run 52903750818) | Passed. The run before (`254f13c`, 52896497789) failed at the first request for a code, "You're offline", and so tested nothing after it |
| Scan of the history for secrets | Passed, with one exact exception for a public commit number ([SECURITY.md](SECURITY.md)) |

**Not explained:** on GitHub's Macs the first request for a code failed in three runs (51911061186, before the mailbox was merged; 52874798140; 52896497789) and went well in others with the same app code. Suspected: the test
server on a very busy machine. The journeys now ask once more, as the app says, and the report tells what the server answered and how long it took. In the run that passed it had nothing to tell.

## The iPhone's mailbox looks by itself, 2026-12-30
Merged into `main` on 2026-12-30. App code of commit `e7ac60d`; only tests, tools and documents changed after it. Simulator and local test server only, **no physical iPhone**. What it should do: [WIDGET.md](WIDGET.md#the-look-on-the-iphone).
A forced look and one that iOS started by itself are told apart ([TESTING.md](TESTING.md#phone-journeys)).

| Check | Result |
|---|---|
| App closed, a new letter, nobody touches the phone: the widget changes by a look that iOS started, with a shortened interval | Yes, on the simulated iPhone (iPhone 17 Pro, iOS 26.4): 335 seconds after the last word it had (planned: 300 or later), one request, the question lies in both sizes. The app was looked for 125 times meanwhile and never ran |
| A forced look | Worked with a made-up key: the widget read the key and heard the refusal |
| Without the test setting the interval is 4 hours; a production build with it is refused | Yes, in the tests of the logic and of the configuration. The 4 hours themselves were not waited for |
| The server's answer compared with the app's own rule, over many made-up mailboxes | The same in 600 mailboxes, all 11 kinds among them |
| Request and answer hold only the key and one word | Yes: 76 bytes sent, 17 to 27 received, plus the usual headers and the public key of the app |
| A session that was ended elsewhere, app closed, nobody touches the phone | Seen on the simulated iPhone: iOS started the look by itself, 332 seconds after the last word (planned for this test: 300 or later). One request, the mailbox closed in both sizes, the key was given up, and no request came in the next 11 minutes |
| An answer that comes after signing out | Dropped, with nobody or somebody else signed in by then, at every step of a look. Tried with stand-ins for the Keychain, not with Apple's |
| A look writes nothing on the server; bytes and time of one look | Nothing written. [Figures](OPERATING_COSTS.md) |
| Server unreachable or an unclear answer: the picture stays | Yes: a look that iOS started 341 seconds after the last one, connection cut, nothing changed. Unclear answers: 31 pairs of status and answer in the tests of the logic |
| "Write" on the medium mailbox, with the app closed, leads to the page for writing | Yes, on the simulated iPhone, picture looked at |
| All ten Android journeys on the final code | All passed at the first try, app code of `e7ac60d`, two virtual phones with Android 16 side by side |
| App tests, database tests, script tests | 1,080 app tests passed, and two added afterwards; 288 database tests passed, none skipped; 95 script tests of the workflows and the iPhone check passed |
| Signing out in the app | Closed mailbox, record and last look gone from the phone, the key gone from the server. Another person and a suspension: tests only |
| Run at GitHub | 52874798140: build, pictures and "session ended" passed; the part with the real app stopped at signing in, because the test server's sign-in service answered with an error whose cause is not known. 52885703309 repeated that part alone: passed at the first sign-in. An attempt on Intel Macs (52876029180) built the app, but the Macs were too slow and lost their connection: no result for the widget |
| Independent review of the final fixes | Security, behaviour and code quality: accepted, nothing required in the code. [What they found](AGENT_REVIEWS.md) |

**Not run:** a physical iPhone, signing with a free or a paid Apple account, the full 4 hours, the battery.

## The mailbox on the home screen, 2026-12-26
Merged into `main` on 2026-12-30. Android: **virtual phones only**, Android 16, and a short run on Android 7, against the local test server. What it should do: [WIDGET.md](WIDGET.md).

| Check | Result |
|---|---|
| All app tests | 1,030 passed, none failed or skipped |
| Script tests of the iPhone check and of the workflows | 76 passed |
| All seven kinds of mail (note, question, answer and every mixture), compared with the dots in the app | The same |
| All 11 states and six colors, light and dark | Drawn, each different: [gallery](gallery/widget.html) |
| Button in the app, both sizes, changing the size, text at 100 to 200% | Worked |
| Opening the last letter | Closes the mailbox |
| A letter that arrives with the app closed | Appeared after a look. The look was forced, not waited for |
| App updated; phone restarted | The widget stays; after the restart the planned look, too |
| Signing out | Record and planned look gone, neutral mailbox |
| Another person signs in | The mailbox shows theirs |
| Child account | No look is planned |
| Session ended from another device, app closed | Cleared by the next look |
| Server unreachable | The last picture stays |
| Taps with the app open, in the background, ended by Android, force-stopped | Led to the right page |
| Last widget removed | The planned look is cancelled |
| Phone's text size changed while the widget is on the home screen, with the app running and without | With the app in the background: rearranged at once, and back again. Not tried without the app running |
| Opened from its icon after a look, while Android still kept the app | A letter that came in between appears |
| Phone restarted, then opened from the recent apps after a tap on "Write" | Opens Notes, not the old address |
| Android 7: both sizes in the list; the medium one put on the home screen, signed out and with letters; a tap with the app closed | Worked, no crash. An earlier build of the same day |
| Journeys 02, 03, 06 and 08 (a note; question and answer; connecting and blocking; keeping and finding), virtual phone, Android 16 | Passed. The other six were not run here |
| Release build for the processors of real Android phones (arm64) | Built without an error; not installed on a phone |
| iPhone: the widget's own code on a Mac at GitHub | Compiles; 198 of 198 records (11 states, 6 colors, 3 looks) drawn without a problem |
| iPhone 17 Pro in the simulator, iOS 26.4, run 52056908828 on `dc810bf` | All 12 steps passed. Both sizes added by hand of a test; 18 pictures each in light and dark (every state and color), all looked at: [gallery](gallery/widget.html#iphone) |
| The same run, with the real app | A record left behind is cleared when nobody is signed in; an unopened note opens the mailbox after signing in; signing out closes it; the record stays out of the backup |
| The same run, taps on the small mailbox, "Questions" and the medium mailbox, with the app closed | Led to Notes, Questions and Notes. The note stayed sealed. "Write" was not tapped there |
| The same run, tinted and clear home screen; what a screen reader finds | Mailbox in its own colors; state and shortcuts are named |
| Earlier runs of the iPhone journey | Five failed: the first on a build error in the widget (fixed), three on mistakes in the check itself, one because GitHub had no Mac. The last mistake: the pictures showed the page with the app's icon, not the one with the widgets. Now a picture counts only if it shows that page, and a test breaks this on purpose |

**Not run:** any physical phone, Android versions other than 7 and 16, iOS versions other than 26.4, a locked iPhone (only the drawing for it), larger text on the iPhone's home screen (only drawn by the widget's code), the battery over days, cards lower than two rows.

## Changes of 2026-12-25: Questions, dots, "Preview", the "?" beside "Color"

| Check | Result |
|---|---|
| App tests | 919 passed, in 66 files, none failed or skipped; 22 of them are new. (The 915 below count the 18 against the real server too.) An earlier run of all at once, beside a build and a virtual phone, had ten failures by the time limit; those files passed when run again |
| Script and pilot tests | 98 passed |
| Types, lint | Passed |
| Deliberate breaks | 14 in the new code, each loaded, each noticed by a test |
| Journeys 03 and 09, virtual phone, Android 16 | Passed. The others were not run here |
| Text twice as large, light | Notes, Questions and the explanation of the color looked at: nothing cut off but the question on the envelope, which ends after two lines |
| [Gallery](gallery/index.html) | 88 of 140 pictures taken anew, all looked at; the other 52 are of 2026-12-24 |
| The look for something unopened | 7 to 10 ms among 10,000 letters, 34 to 41 ms among 50,000, on this computer |
| Database tests, tests against the real local server | Not run: nothing there changed |
| iPhone, TalkBack, VoiceOver, physical phones | Not tried here. The spoken words are checked by app tests only |
| Store pictures | Still those of 2026-12-24, without the dots. To be taken anew before a release |

## App code of 2026-12-24, automated

| Check | Passed | Failed | Skipped |
|---|---|---|---|
| App tests: rules, storage, sync, outbox, search, screens | 915, in 66 files | 0 | 0 |
| App against the real local server | 18 | 0 | 0 |
| Database: access, functions, concurrency, retention, attacks | 271 | 0 | 0 |
| Scripts: backup, restore, pilot, workflows | 96 | 0 | 0 |
| Types, lint, database lint | Passed at GitHub, run 51707913117 | | |
| Expo configuration check | 20 of 20 | 0 | 0 |
| Secret scan of the whole history | Passed at GitHub, run 51707913139 | | |

The restore exercise of 2026-12-24 compared 50 tables and 210 rows, all the same, and noticed all 20 deliberate faults. A filled server that was brought up to the version without
collected stamps had the same content in all 51 tables compared.

Two single failures are on record. One app test failed once on 2026-12-23 and its name was not kept; it has not been seen again. One database test failed once on 2026-12-24, because it
counted rows that other tests were writing; it now counts only its own.

## App code of 2026-12-24, phones

| Check | Result |
|---|---|
| Journeys 01 to 10 at GitHub, Android 14 (API 34) | All ten passed on `926f14c`, run 51707913104 |
| Journeys on the virtual phone here, Android 16 | Journey 02 passed 10 of 10 times. The other nine passed with an earlier build (file checksum begins with `10276a67`) only |
| Journeys on Android 7, 9 and 10 | Not run, and no longer possible: the app forbids screenshots there, and the test tool needs them |
| Nine iPhone journeys and the check of the app's files, simulator at GitHub | On `926f14c`, run 51707913180: all nine passed; the app's files hold nothing readable, also after a change of person (iPhone 17 Pro, iOS 26.4) |
| App switcher on Android, open letter and recovery code | Blank in every kept picture seen; one gap while the finger is down on Android 10. Table below |
| App switcher on the iPhone | On `66a330f` (same app code), run 51730247009, iPhone 17 Pro Max, iOS 26.4: the picture iOS keeps of the Write page with the keyboard open, dark theme, left by opening another app, is one plain colour (1320 × 2868, 0 % of another; differences of up to 8 levels count as equal). The typed words were scrolled out of view before, so no hidden words were tested. One of four new pictures was judged; the other three have the same sizes as files. There was no run without the cover: that the cover makes it blank is inferred. The return after this picture was not checked, only one after an earlier trip to the home screen. For comparison, the picture of Apple's Settings has 45 % of other colours. Not seen: the switcher itself (the test's swipe did not open it), a received letter, the light theme, an iPad, a real iPhone. The report does not name the checksum of the app. An independent review calls this evidence partial ([AGENT_REVIEWS.md](AGENT_REVIEWS.md)) |
| Next tap after a double tap, which was sometimes lost | Fixed: a dialog, sheet or message leaves only when no finger is on it, at most 700 ms later. Covered by app tests and journey 02 |
| App ends at its start on Android 14 | Seen once in 80 starts of an earlier build, on a virtual phone. The cause, Android's sampled memory check, was on in 7 of 600 starts before the fix and in 0 of 600 after it. This counts the check, not crashes |
| Every screen in light and dark ([gallery](gallery/index.html)) | 70 screens, 140 pictures, Android 16, app code `926f14c`; all looked at |
| Store pictures, iPhone | Six in `assets/store/ios`, 1320 × 2868, taken on `337f980`, run 51702091715; all six looked at |
| Store pictures, Android | Six in `assets/store/android`, Android 16, app code `926f14c`; all looked at |

### App switcher on Android
Virtual phones, 2026-12-24, one build of `926f14c` for all, with an open letter and with a recovery code. The page was back afterwards everywhere, and nothing crashed.

| Android | Finger still down | After letting go | By the switcher button | By Home | Screenshots |
|---|---|---|---|---|---|
| 7.0 | no gestures | – | blank | blank | forbidden |
| 8.0 | no gestures | – | blank | blank | allowed |
| 9, three buttons | no gestures | – | blank | blank | forbidden |
| 10 | **page readable** | blank | not seen with this build (the automation got no picture); blank with an older build of the same cover | blank | forbidden |
| 11, 13, 14, 15, 16 | blank | blank | blank | blank | allowed |

On 13 and 14, letting go with the recovery code open led to the home screen without a card, so only the letter was seen there. Seen with older builds of the same cover: dialogs, sheets,
the composer, quick flicks, dark theme and the share sheet; on 11 and 13 also that taps on the paper press nothing. A simulation of 670,000 steps covered 13 Android versions (API levels).

**Not run:** 7.1, 8.1, 12, 12L; the bar with two buttons on 9 and on 11 or newer; real phones and other makers; TalkBack; the switcher over a permission question; turning the phone with the finger down.

## Earlier builds
Seen before notes and questions were separated, the Archive opened on what was put away and collecting stamps was removed. These results say nothing about the pages changed since.

| Android journey | Result on a virtual Pixel 7, Android 16 (`d4e930d`) |
|---|---|
| 01 First start: welcome, age before email, code, profile, still signed in after closing | Passed |
| 02 Send a note with a double tap: it arrives once; another person signs in and opens it | Passed, also at EDGE speed |
| 03 Question, half an answer, Android back, continue, send | Passed |
| 04 Write offline, close the app, reopen, reconnect: goes out by itself, once | Passed |
| 05 Delete the account with a fresh code | Passed |
| 06 Invitation link, request, accept, block; the blocked person sees no sign of it | Passed |
| 07 Reminder asks for permission only when turned on, and is scheduled | Passed |
| 08 Open, favourite, put away, find by a word; the same on an empty phone | Passed |
| 09 Keep a question for later, answer it offline, the asker reads the answer | Passed on `0a7f319` |
| 10 Parent gives test permission, the child joins with the code, writes with the parent, permission is taken back | Passed |
| CAPTCHA with Cloudflare's test key (separate build) | Passed |

All ten also passed at GitHub on Android 14 (`5cef534`, run 51578906132). On Android 7 journeys 02 (`d4e930d`) and 09 (`221092b`), on Android 7 and 11 the six main ones on older builds.

| Look | Result |
|---|---|
| Tablet upright and sideways, phone sideways, small phone, 200% text; longest name, longest note | Readable, nothing cut off |
| Phone turned, or app left, while a letter opens | The letter is there afterwards |
| Start-up picture, light and dark; icon on Android 16, coloured and with themed icons; envelope mark while the app opens | Fine |
| External keyboard alone (Android 16) | Focus comes back to the button. Escape in a dialog left its button dead: fixed, with a test. A letter written, sealed, sent and opened by keys alone was reported, but no record was kept: to be repeated |
| Movement of the heart (Android 16) | Runs and settles in about half a second. How smooth it is on a real phone is open. A pressed card and the loading page are covered by a test only |
| Letters in the app's files, phone log | No letter text, name, address or token: Android 7 on `221092b`, Android 16 on `0a7f319`. A planted file was found each time |
| Links to a page that does not exist, Help from a closed app, the tap after a double tap on "Sign out" | Fine on Android 7 (`221092b`) and 16 (`86ce3b3`); 0 of 3 taps lost |

| iPhone, Apple's simulator at GitHub | Result |
|---|---|
| Unsigned release build | Builds; app has its privacy manifest and code |
| Nine journeys with a server and a second person (`5cef534`, run 51578906229): account, invitation code, note, reading, question and answer, archive and search, stamp book (since removed), writing offline, another person on the same phone | Passed on a virtual iPhone 17 Pro, iOS 26.4, Mac with an Apple chip |
| Files on the phone, after the first person and after the second | The database cannot be opened without its key; no reply, address, token or cookie in any file |
| Four old cache files planted, app started | Deleted. Nobody has shown that they would stay without our code; without it, though, new replies did stay (`02cfac9`) |
| Names of the controls for a screen reader on three pages | Present, in a sensible order. Nobody has listened to VoiceOver |
| Clock and keyboard in the theme chosen in the app (`7db85a1`, run 51621244339) | White clock and dark keyboard seen |

## Archive speed on the phone, earlier build
The real app with its **encrypted** database on the virtual Pixel 7 (Android 16, 3 GB of memory, drawing without a graphics card), the server on the same computer.
A real phone and a real network differ. `.maestro/extra/many-letters.yaml`; one run each, the starts five times. The 50,000 were measured one build later.

| Letters | First download of all | Search, from typing to the result | Start (median, first picture) | Memory | Files on the phone | Received |
|---|---|---|---|---|---|---|
| 1,000 | 4 s | 0.2 s | 1.1 s | 149 MB | 1.4 MB | 0.6 MB |
| 10,000 | 50 s | 0.1 s | 0.8 s | 149 MB | 13 MB | 5.8 MB |
| 50,000 | 3 min 37 s | 0.8 s | 0.8 s | 152 MB | 49 MB | 29 MB |

- The search time includes what the test tool needs. After closing, the first page was back in 3 to 4 s, again with the tool.
- All of it downloads once, on a new phone. Afterwards only new letters are fetched. The oldest letters come first, so the newest appear at the end.
- Memory does not grow with the number of letters. Letters of about 170 characters; 2,000 characters take more room, see [OPERATING_COSTS.md](OPERATING_COSTS.md).

## Archive speed on a desktop
On this computer (Intel i5-14400F, Windows 11, Node 24, SQLite without encryption), not on a phone: `node scripts/measure-archive.mjs`.

| Letters | First page | Slowest search | Storing all of them once | Size |
|---|---|---|---|---|
| 1,000 | 0.2 ms | 0.7 ms | 0.15 s | 1.6 MB |
| 10,000 | 0.2 ms | 15 ms | 1.5 s | 15.7 MB |
| 50,000 | 0.2 ms | 73 ms | 7.3 s | 78 MB |

## Pilot, backup, store
| Check | Result |
|---|---|
| Pilot server: start, safety checks, two made-up people write to each other, stop | Passed with the final code on a trial server. The final pilot app (`3806745`) on Android 16 reached the owner's server over the encrypted connection; an address without an invitation got no code and no account |
| Pilot app: built for the address in the Wi-Fi, signed with its own key; key survives `erase` | Passed on an earlier version |
| Information pages in the pilot app (Android 16) | Privacy opens (`8c8aa07`), Terms and Guidelines open (`3806745`). What only the owner can fill in is marked in them |
| The pilot app on a virtual phone, over the encrypted Wi-Fi address: invitation, code, account, deletion | Passed on Android 16 and 7 on earlier versions |
| The same app with the phone's clock set forward by an hour and by two, so that the sign-in is renewed again and again; closed and opened in between | 40 renewals in a row accepted, still signed in |
| An app made for another server, led to this one | Refused the certificate and sent nothing (Android 16) |
| Backup, server erased, restored from the folder alone, everything compared | Passed on 2026-12-24, see above |
| Android App Bundle, the format Google Play takes, test variant | Builds (earlier version) |
| Production build without real values | Refused, as intended |

## Not executed
| What | Why |
|---|---|
| A physical phone | None connected |
| Hosted server, real email delivery, a backup of the hosted server | No hosted project yet |
| Real CAPTCHA key, consent provider, store age signals | Need the owner's accounts |
| Signed iPhone build, a real iPhone | Need an Apple developer account |
| Listening to TalkBack and VoiceOver | Needs a person; labels, order and announcements are covered by tests |
| Daily clean-up on a schedule | Runs only once hosted; the function itself is tested |
