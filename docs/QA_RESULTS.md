# Test results

2026-12-23, on the app and server code of `286e905`; later commits only change the iPhone check and documents. Local server only, no real people.
How to repeat each check: [TESTING.md](TESTING.md). GitHub repeats the automated ones, also the live tests, when code is pushed:
<https://github.com/amanda-mwu/theNote/actions>.

## Automated

| Check | Passed | Failed | Skipped |
|---|---|---|---|
| App tests: rules, storage, sync, outbox, search, screens | 576 | 0 | 0 |
| App against the real local server | 16 | 0 | 0 |
| Database: access, functions, concurrency, retention, attacks | 215 | 0 | 0 |
| Backup and restore scripts | 12 | 0 | 0 |
| Types, lint, database lint | clean | – | – |
| Expo configuration check | 20 | 0 | 0 |
| Secret scan of the history | no finding | – | – |

One full run of the app tests on this day had a single failure whose name was not recorded. More than 20 full runs since were clean.

## On a phone
Virtual Pixel 7, Android 16 (API 36), release build (SHA-256 `e5eee821…d75311`). **No physical phone has been used.**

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
| 09 Keep a question for later, answer it offline, the asker reads the answer | Passed |
| 10 Parent gives test permission, the child joins with the code, writes with the parent, permission is taken back | Passed |
| CAPTCHA with Cloudflare's test key (separate, earlier build) | Passed |

| Look | Result |
|---|---|
| 59 screens in light and dark | [Gallery](gallery/index.html) |
| Tablet upright and sideways, phone sideways, small phone, 200% text; longest name, longest note | Readable, nothing cut off |
| Phone turned, or app left, while a letter opens | The letter is there afterwards |
| Start-up picture, light and dark; Tab and Enter on a keyboard | Fine |
| App switcher (Android 16) | Blank once the app was left; shows an open letter to whoever goes there straight from it |
| Letters in the app's files, phone log | No letter text, name or address; checked on an earlier build (`5b7f4f4`) |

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
| Install, open, still running after 25 s in the simulator | Passed on `23e6289` |
| Tap from the welcome pages through the birth date to the email page; closed and opened again | Passed on `23e6289`, Mac with an Apple chip. There is no server in this run, so nothing behind the sign-in has ever been used on iOS. The Intel Mac failed while installing libraries, before our code |
| Signed build, real iPhone, VoiceOver | Not run: needs an Apple developer account |

## Pilot, backup, store
| Check | Result |
|---|---|
| Pilot server: start, safety checks, two made-up people write to each other, stop | Passed |
| Pilot app: built for the address in the Wi-Fi, signed with its own key; key survives `erase` | Passed |
| Backup, server erased, restored from the folder alone, everything compared | Passed; 17 of 17 deliberate faults noticed |
| Android App Bundle, the format Google Play takes, test variant | Builds (earlier commit) |
| Production build without real values | Refused, as intended |

## Not executed
| What | Why |
|---|---|
| A physical phone, older Android versions | None connected |
| Hosted server, real email delivery, a backup of the hosted server | No hosted project yet |
| Real CAPTCHA key, consent provider, store age signals | Need the owner's accounts |
| Listening to TalkBack and VoiceOver | Needs a person; labels, order and announcements are covered by tests |
| Daily clean-up on a schedule | Runs only once hosted; the function itself is tested |
