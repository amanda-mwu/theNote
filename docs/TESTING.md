# Testing

What was run, when, and with which result is in [QA_RESULTS.md](QA_RESULTS.md).

| Command | Covers | Needs |
|---|---|---|
| `npm run typecheck`, `npm run lint` | Types and code rules | – |
| `npm test` | Rules, storage, sync, outbox, search, screens. The `live` project talks to the real local server and is skipped without it | Local stack for `live` |
| `npm run test:db` | Access rules, every server function, concurrency, retention, deletion, attacks, speed with 10,000 letters | Local stack |
| `supabase db lint --level error` | Database functions | Local stack |
| `npm run check:config` | App configuration and dependency versions | Network |
| `npx expo export --platform android --platform ios` | Both app bundles compile | – |
| `npm run test:device` | Journeys on a phone, files in `.maestro` | Emulator or phone, test build, [Maestro](https://maestro.dev), Java 17 |

GitHub runs everything except the live and phone tests on every push to `main`, and scans the history for secrets.

## Phone journeys
1. `supabase db reset` for the made-up people. Never do this on a hosted project.
2. `npm run build:android:test`, then `adb install -r dist/app-release.apk`.
3. `npm run test:device`, or one journey: `npm run test:device -- .maestro/02-send-a-note.yaml`.

`.maestro/extra` holds five journeys that don't run by themselves, and a script:

| File | Does |
|---|---|
| `tour.yaml` | Photographs the main screens: `NAME=dark npm run test:device -- .maestro/extra/tour.yaml` |
| `store.yaml`, `store-mina.yaml` | Take the store pictures |
| `captcha.yaml` | Needs a build with Cloudflare's test key: `EXPO_PUBLIC_CAPTCHA_SITE_KEY=3x00000000000000000000FF npm run build:android:test` |
| `many-letters.yaml` | Times 10,000 letters. First `node .maestro/extra/many.mjs`, which prints the address to pass as `NAME` |

Screenshots go to `~/.maestro/tests`. Run one emulator at a time on a computer with 16 GB of memory.

## Rules
- A test counts only if it can fail. For a new rule, break the code once and see the test fail.
- Read the number of skipped tests. A server that isn't running shows up as skipped, not failed.
- Test data uses `@example.com` addresses only, and tests remove the people they make.
- Nothing in a test may print letter text, codes or tokens of a real account.
- Screens are checked in light and dark, on a small phone, and with text at 200%.
