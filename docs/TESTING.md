# Testing

What was run, when, and with which result is in [QA_RESULTS.md](QA_RESULTS.md).

| Command | Covers | Needs |
|---|---|---|
| `npm run typecheck`, `npm run lint` | Types and code rules | – |
| `npm test` | Rules, storage, sync, outbox, search, screens. The `live` project talks to the real local server and is skipped without it | Local stack for `live` |
| `npm run test:db` | Access rules, every server function, concurrency, retention, deletion, attacks, speed with 10,000 letters | Local stack |
| `npm run test:scripts` | Backups: encryption, key, copies, what is removed and what never is. The pilot's certificates, and its commands without a server. When each workflow at GitHub may start, and with which rights | – |
| `supabase db lint --level error` | Database functions | Local stack |
| `npm run check:config` | App configuration and dependency versions | Network |
| `npx expo export --platform android --platform ios` | Both app bundles compile | – |
| `node scripts/restore-check.mjs --exercise` | A real encrypted backup, restored after its server is gone, and compared piece by piece ([RECOVERY.md](RECOVERY.md)) | Docker, Supabase command line |
| `node tests/pilot/two-people.mjs` | Two people through the pilot server and its network address ([PILOT.md](PILOT.md)) | An empty trial server, see the file |
| `node scripts/measure-archive.mjs` | Speed with 1,000, 10,000 and 50,000 letters on this computer | – |
| `npm run test:device` | Journeys on a phone, files in `.maestro` | Emulator or phone, test build, [Maestro](https://maestro.dev), Java 17 |

GitHub scans the whole history for secrets with every push and every pull request (`repository-scan.yml`). When code changes on `main` it also runs everything except the phone tests, the restore exercise and the speed measurement, tries the pilot server and looks for known
weaknesses in dependencies. The phone runs (`android.yml`, `ios.yml`) start with every change to the app while the repository is public; the iPhone run queues again by itself when GitHub has no Mac
free (`ios-again.yml`). While it is private they start only by hand, with the box `use_included_minutes` ticked, because those minutes cost money.
To repeat a run choose "Re-run all jobs", never "Re-run failed jobs": that one starts nothing. In a private repository start a new run instead.
`widget-ios.yml` puts the [mailbox](WIDGET.md) on the home screen of a simulator and photographs it. It follows the same rules about public and private, but starts by itself only on the branch `feature/home-screen-widget`.
Its app is built with `MAILBOX_LOOK_MINUTES`, so that the iPhone's widget looks after minutes instead of 4 hours. A production build with that setting is refused.
A failed app test leaves its name and circumstances in `test-results/failed-tests.log`.

## Phone journeys
1. `supabase db reset` for the made-up people. Never do this on a hosted project.
2. `npm run build:android:test`, then `adb install -r dist/app-release.apk`.
3. `npm run test:device`, or one journey: `npm run test:device -- .maestro/02-send-a-note.yaml`.

The journeys can't run on Android 7, 9 and 10: the app forbids screenshots there, and Maestro needs them. Check those versions by hand. Use one build for all versions.
`tests/pilot/recents.test.ts` can't show what the app switcher shows; that has to be seen on a phone of each version, see "Versions" in [RELEASE.md](RELEASE.md#versions).

The same goes for the mailbox on the home screen: `tests/pilot/mailbox-widget*.test.ts` keep its settings in place, but how it looks and when it changes has to be seen on a phone.
`tests/db/mailbox-key.test.mjs`, part of `npm run test:db`, compares the server's answer for the iPhone's widget with the app's own rule, and tries the key where it must not work.

Say which kind of look a result is about; one does not prove the other:

| Kind | Shows | Does not show |
|---|---|---|
| **Forced**: a test or the app asks for a new drawing | That a look works and what it draws | That the phone ever starts one |
| **Started by the phone**, with the shortened interval, the app not running and nobody touching anything | That Android or iOS wakes it by itself | How long the phone waits in daily use |
| **Started by the phone after the real 4 hours**, on a real phone | Daily use | – |

`.maestro/extra` holds journeys that don't run by themselves, and a script:

| File | Does |
|---|---|
| `tour.yaml` | Photographs the main screens: `NAME=dark npm run test:device -- .maestro/extra/tour.yaml` |
| `shapes.yaml` | Six pages on another screen size, direction or text size; set it with `adb shell wm size`, `settings put system user_rotation` or `font_scale` first |
| `disturbed.yaml` | Turns the phone and leaves the app while letters open; see its first lines |
| `gallery-*.yaml` | Photograph every screen for `docs/gallery`, see the first lines of `scripts/gallery.mjs` |
| `store.yaml`, `store-mina.yaml` | Take the store pictures |
| `captcha.yaml` | Needs a build with Cloudflare's test key: `EXPO_PUBLIC_CAPTCHA_SITE_KEY=3x00000000000000000000FF npm run build:android:test` |
| `many-letters.yaml` | Times 1,000 to 50,000 letters. First `node .maestro/extra/many.mjs <number>`, which prints the address to pass as `NAME`; `NEWEST` is the number minus 1 |
| `mailbox.mjs` | Puts something unopened into Theo's mailbox, for looking at the widget: `node .maestro/extra/mailbox.mjs note_answer`. The names are those of `mail` in [WIDGET.md](WIDGET.md). Local server only |

Screenshots go to `~/.maestro/tests`. Run one emulator at a time on a computer with 16 GB of memory.

## Rules
- A test counts only if it can fail. For a new rule, break the code once and see the test fail.
- Read the number of skipped tests. A server that isn't running shows up as skipped, not failed.
- Test data uses `@example.com` addresses only, and tests remove the people they make.
- Nothing in a test may print letter text, codes or tokens of a real account.
- Screens are checked in light and dark, on a small phone, and with text at 200%.
