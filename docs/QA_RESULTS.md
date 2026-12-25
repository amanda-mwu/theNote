# Test results

State of 2026-12-24, final code: commit TODO-FINAL. Local servers only, no real people, **no physical phone**.
How to repeat each check: [TESTING.md](TESTING.md). GitHub repeats the automated ones when code is pushed; its runs are under *Actions* in the repository.

## Final code, automated

| Check | Passed | Failed | Skipped |
|---|---|---|---|
| App tests: rules, storage, sync, outbox, search, screens | TODO-FINAL | | |
| App against the real local server | TODO-FINAL | | |
| Database: access, functions, concurrency, retention, attacks | TODO-FINAL | | |
| Scripts: backup, restore, pilot, workflows | TODO-FINAL | | |
| Types, lint, database lint | TODO-FINAL | | |
| Expo configuration check | TODO-FINAL | | |
| Secret scan of the whole history | TODO-FINAL | | |

The restore exercise of 2026-12-24 compared 50 tables and 210 rows, all the same, and noticed all 20 deliberate faults. A filled server that was brought up to the version without
collected stamps had the same content in all 51 tables compared.

Two single failures are on record. One app test failed once on 2026-12-23 and its name was not kept; it has not been seen again. One database test failed once on 2026-12-24, because it
counted rows that other tests were writing; it now counts only its own.

## Final code, phones

| Check | Result |
|---|---|
| Journeys 01 to 10 at GitHub, Android 14 (API 34) | TODO-FINAL |
| Journeys on the virtual phones here (Android 16, Android 7) | TODO-FINAL |
| Nine iPhone journeys and the check of the app's files, simulator at GitHub | TODO-FINAL |
| App switcher: open letter, draft, search, account, recovery code; an ordinary screenshot still works | TODO-FINAL |
| Every screen in light and dark ([gallery](gallery/index.html)) | TODO-FINAL |
| Store pictures, Android and iPhone | TODO-FINAL |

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
| Pilot server: start, safety checks, two made-up people write to each other, stop | Passed on an earlier version; final code: TODO-FINAL |
| Pilot app: built for the address in the Wi-Fi, signed with its own key; key survives `erase` | Passed on an earlier version |
| Privacy page, tapped before joining in the pilot app of `8c8aa07` (Android 16) | Opens; what only the owner can fill in is marked. Terms and guidelines were tapped too, but the pictures kept show the privacy page: not proven |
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
