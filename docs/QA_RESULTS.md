# Test results

2026-12-24, on the app and server code of `5cef534`, unless a row names another commit; later commits only change documents. Local server only, no real people.
How to repeat each check: [TESTING.md](TESTING.md). GitHub repeats the automated ones, also the live tests, when code is pushed:
<https://github.com/amanda-mwu/theNote/actions>.

## Automated

| Check | Passed | Failed | Skipped |
|---|---|---|---|
| App tests: rules, storage, sync, outbox, search, screens | 832 | 0 | 0 |
| App against the real local server | 18 | 0 | 0 |
| Database: access, functions, concurrency, retention, attacks (locally on `221092b`, no server change since; at GitHub on `5cef534`) | 271, three full runs | 0 | 0 |
| Scripts: backup, restore, pilot, workflows | 39 | 0 | 0 |
| Types, lint, database lint | clean | – | – |
| Expo configuration check | 20 | 0 | 0 |
| Secret scan of the whole history, all branches | no finding | – | – |

One full run of the app tests on 2026-12-23 had a single failure whose name was not recorded. It has not been seen again.
One database test failed once on 2026-12-24: it counted rows that other tests were writing at the same time. It now counts only its own, and still notices a deliberate trace.

## On a phone
Virtual Pixel 7, Android 16 (API 36), release build of `d4e930d` (SHA-256 `5fe13d84…26565b`), before the last two changes to signing in and out. GitHub played all ten on the final code, see below. **No physical phone has been used.**

| Journey | Result |
|---|---|
| 01 First start: welcome, age before email, code, profile, still signed in after closing | Passed |
| 02 Send a note with a double tap: it arrives once; another person signs in and opens it | Passed, also at EDGE speed |
| 03 Question, half an answer, Android back, continue, send | Passed |
| 04 Write offline, close the app, reopen, reconnect: goes out by itself, once | Passed |
| 05 Delete the account with a fresh code | Passed |
| 06 Invitation link, request, accept, block; the blocked person sees no sign of it | Passed |
| 07 Reminder asks for permission only when turned on, and is scheduled | Passed |
| 08 Open, favourite, put away, find by a word; the same on an empty phone; the earned stamp is in the book | Passed |
| 09 Keep a question for later, answer it offline, the asker reads the answer | Not repeated here, the computer ran short of memory. Passed on `0a7f319`, and at GitHub on the final code |
| 10 Parent gives test permission, the child joins with the code, writes with the parent, permission is taken back | Passed |
| CAPTCHA with Cloudflare's test key (separate, earlier build) | Passed |

| Look | Result |
|---|---|
| 69 screens in light and dark | [Gallery](gallery/index.html) |
| Tablet upright and sideways, phone sideways, small phone, 200% text; longest name, longest note | Readable, nothing cut off |
| Phone turned, or app left, while a letter opens | The letter is there afterwards |
| Start-up picture, light and dark | Fine |
| External keyboard alone (Android 16): choose a person and an idea, type a letter, seal and send it, open another | Works, focus comes back to the button. Escape in a dialog left its button dead: fixed and tried again. The letter arrived once |
| App switcher (Android 16) | Blank once the app was left; shows an open letter to whoever goes there straight from it |
| App switcher (Android 7) | Shows an open letter, also after the app was left |
| Icon on Android 16, coloured and with themed icons; envelope mark while the app opens | Fine |
| Movement of the heart, of a pressed card and of the loading page (Android 16) | Runs and settles in about half a second. How smooth it is on a real phone is open |
| Letters in the app's files, phone log | No letter text, name, address or token: Android 7 on `221092b`, Android 16 on `0a7f319`. A planted file was found each time |
| Links to a page that does not exist, Help from a closed app, the tap after a double tap on "Sign out" | Fine on Android 7 (`221092b`) and 16 (`86ce3b3`); 0 of 3 taps lost |

| Other Android versions | Result |
|---|---|
| Android 7 (API 24) | 02 passed on `d4e930d`, 09 on `221092b`; the pilot app of `8c8aa07`: account made and deleted. The six main journeys on an older build |
| Android 11 (API 30) | The six main journeys passed on an older build (`c95c63d`) |
| Android 14 (API 34), at GitHub | All 10 journeys passed on `5cef534` ([run 51578906132](https://github.com/amanda-mwu/theNote/actions/runs/51578906132)) |

## Archive speed on the phone
The real app with its **encrypted** database on the virtual Pixel 7 (Android 16, 3 GB of memory, drawing without a graphics card), the server on the same computer.
A real phone and a real network differ. `.maestro/extra/many-letters.yaml`; one run each, the starts five times. The 50,000 were measured one build later.

| Letters | First download of all | Search, from typing to the result | Start (median, first picture) | Memory | Files on the phone | Received |
|---|---|---|---|---|---|---|
| 1,000 | 4 s | 0.2 s | 1.1 s | 149 MB | 1.4 MB | 0.6 MB |
| 10,000 | 50 s | 0.1 s | 0.8 s | 149 MB | 13 MB | 5.8 MB |
| 50,000 | 3 min 37 s | 0.8 s | 0.8 s | 152 MB | 49 MB | 29 MB |

- The search time includes what the test tool needs. After closing, the app was back on Home in 3 to 4 s, again with the tool.
- All of it downloads once, on a new phone. Afterwards only new letters are fetched. The oldest letters come first, so the newest appear at the end.
- Memory does not grow with the number of letters. Letters of about 170 characters; 2,000 characters take more room, see [OPERATING_COSTS.md](OPERATING_COSTS.md).

## Archive speed on a desktop
On this computer (Intel i5-14400F, Windows 11, Node 24, SQLite without encryption), not on a phone: `node scripts/measure-archive.mjs`.

| Letters | First page | Slowest search | Storing all of them once | Size |
|---|---|---|---|---|
| 1,000 | 0.2 ms | 0.7 ms | 0.15 s | 1.6 MB |
| 10,000 | 0.2 ms | 15 ms | 1.5 s | 15.7 MB |
| 50,000 | 0.2 ms | 73 ms | 7.3 s | 78 MB |

## iPhone
| Check | Result |
|---|---|
| Unsigned release build for the simulator, on GitHub's Macs | Builds; app has its privacy manifest and code |
| Nine journeys with a server and a second person, on `5cef534` ([run 51578906229](https://github.com/amanda-mwu/theNote/actions/runs/51578906229)): account, invitation code, note, reading, question and answer, archive and search, stamp book, writing offline, another person on the same phone | Passed on a virtual iPhone 17 Pro, iOS 26.4, Mac with an Apple chip |
| Files on the phone, after the first person and after the second | The database cannot be opened without its key; no reply, address, token or cookie in any file |
| Four old cache files planted, app started | Deleted. Nobody has shown that they would stay without our code; without it, though, new replies did stay (`02cfac9`) |
| Names of the controls for a screen reader on three pages | Present, in a sensible order. Nobody has listened to VoiceOver |
| Signed build, real iPhone, VoiceOver | Not run: needs an Apple developer account |

## Pilot, backup, store
| Check | Result |
|---|---|
| Pilot server: start, safety checks, two made-up people write to each other, stop | Passed |
| Pilot app: built for the address in the Wi-Fi, signed with its own key; key survives `erase` | Passed |
| Terms, guidelines and privacy page, tapped before joining in the pilot app of `8c8aa07` (Android 16) | Each opens; what only the owner can fill in is marked |
| The pilot app on a virtual phone, over the encrypted Wi-Fi address: invitation, code, account, deletion | Passed on Android 16 (final code) and 7 (`8c8aa07`) |
| The same app with the phone's clock set forward by an hour and by two, so that the sign-in is renewed again and again; closed and opened in between | 40 renewals in a row accepted, still signed in |
| An app made for another server, led to this one | Refused the certificate and sent nothing (Android 16) |
| Backup, server erased, restored from the folder alone, everything compared | Passed; 17 of 17 deliberate faults noticed |
| Android App Bundle, the format Google Play takes, test variant | Builds (earlier commit) |
| Production build without real values | Refused, as intended |

## Not executed
| What | Why |
|---|---|
| A physical phone | None connected |
| Hosted server, real email delivery, a backup of the hosted server | No hosted project yet |
| Real CAPTCHA key, consent provider, store age signals | Need the owner's accounts |
| Listening to TalkBack and VoiceOver | Needs a person; labels, order and announcements are covered by tests |
| Daily clean-up on a schedule | Runs only once hosted; the function itself is tested |
