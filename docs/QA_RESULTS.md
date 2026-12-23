# Test results

2026-12-23. Server code `d7fa1e5`, app code `d61a49a` (unchanged since), test build `app-release.apk` of that code (SHA-256 `3833070c…fa60e6c8`),
local server only.
How to repeat each check: [TESTING.md](TESTING.md).

## Automated

| Check | Passed | Failed | Skipped |
|---|---|---|---|
| App tests: rules, storage, sync, outbox, search, screens | 356 | 0 | 0 |
| App against the real local server | 12 | 0 | 0 |
| Database: access, functions, concurrency, retention, attacks | 192 | 0 | 0 |
| Types, lint, database lint | clean | – | – |
| Expo configuration check | 20 | 0 | 0 |
| Secret scan of the history | no finding | – | – |

GitHub runs all of these except the live ones on every push: <https://github.com/amanda-mwu/theNote/actions>.

## On a phone
Virtual Pixel 7, Android 16 (API 36), release build. No physical phone and no iPhone has been used.

| Journey | Result |
|---|---|
| First start: welcome, age before email, code, profile, still signed in after closing | Passed |
| Send a note with a double tap, sign out, another person signs in and opens it | Passed |
| Question, half an answer, Android back, continue, send | Passed |
| Write offline, close the app, reopen, reconnect: goes out by itself, once | Passed |
| Delete the account with a fresh code | Passed |
| Invitation link, request, accept, block; the blocked person sees no sign of it | Passed |
| Reminder asks for permission only when turned on, and is scheduled | Passed |
| CAPTCHA with Cloudflare's test key: shown, cancelled, passed (separate build) | Passed |

The seven journeys ran on that build and server; the CAPTCHA one on an earlier build. In the run before, two journeys were cut off when the
connection to the virtual phone dropped.

The checks below were made on the build before it (`5b7f4f4`). Since then only texts on three screens, the app's settings file and the server changed.

| Check on the phone | Result |
|---|---|
| Letters in the app's files | Not readable: database encrypted from its first byte, no letter text, name or address in any file. The search was proven with a control file |
| After the account ends or signs out | Letters file and all stored keys gone |
| Phone log | No letter text or address |
| Permissions | Internet, network state, notifications, start after reboot, vibration, wake lock |
| 10,000 letters | First download under 40 s, search 0.1 s after typing, reopening 3.5 s (includes the test tool) |
| Light, dark, 200% text, small phone | Main screens photographed and looked at |

## Store build
| Check | Result |
|---|---|
| Android App Bundle, the format Google Play takes, test variant | Builds |
| Production variant without a CAPTCHA key, or with example addresses | Refused, as intended |
| Production variant with real values | Not built: the values don't exist yet |

## Not executed
| What | Why |
|---|---|
| Anything on iOS | Needs an Apple account and a Mac or cloud build |
| A physical Android phone, older Android versions, tablets | None connected |
| Hosted server, real email delivery, backups and restore | No hosted project yet |
| Real CAPTCHA key, consent provider, store age signals | Need the owner's accounts |
| Screen reader on a phone | Labels are covered by tests; nobody has listened to TalkBack or VoiceOver yet |
| Daily clean-up on a schedule | Runs only once hosted; the function itself is tested |
