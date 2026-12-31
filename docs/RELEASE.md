# Release

Official requirements checked on 2026-12-23; sources are in `CHILD_SAFETY.md` and `STORE_LISTING.md`.

## Identifiers
`app.config.ts` uses development identifiers (`dev.thenote.app`, plus `.dev` and `.preview`). Replace them with ones the owner controls
**before** the first upload: they can never change afterwards.

## Expo account
Needed for every `eas-cli` command below. Not run yet.
1. `npx eas-cli login`.
2. `npx eas-cli init` creates the project and shows its id. Our configuration is code, so `init` can't write the id into it: set it as
   `EAS_PROJECT_ID` in your terminal and in the Expo environments of step 3. `app.config.ts` reads it. It is not a secret.
3. Set the public variables of `.env.example` for the `preview` and `production` environments with `npx eas-cli env:create`. A production
   build is refused while one is missing.

## Android
- Test build: `npm run build:android:test` creates an APK signed with a debug key. Good for phones, refused by Google Play.
- Store build: `npx eas-cli build --profile production --platform android` creates an app bundle signed with a key EAS makes and keeps.
- Requirements: target API 36, 16 KB pages, Data safety form, content rating, target audience, child safety standards page, account deletion link.
- A new personal developer account must run a closed test with 12 people for 14 days in a row before production.
- Internal test: upload the bundle to Internal testing, add testers by email, share the opt-in link.

## iPhone
- Without an Apple account: `.github/workflows/ios.yml` builds the app for the simulator and plays the main journeys. While the repository is
  public it runs with a push and costs nothing; while it is private only by hand (below). It does not show that the app can be installed on an iPhone.
- A build for a real iPhone needs macOS or EAS, and signing. From Windows: `npx eas-cli build --profile development --platform ios` (simulator) or `production` (signed, needs an
  Apple Developer membership).
- The app carries a second program, the mailbox on the home screen, with the id `<app id>.mailbox` and the app group `group.<app id>`: a shared folder, and the Keychain group for the key of its looks. Both must be signed; `plugins/mailbox-widget.js` tells EAS so. Never tried with an account.
- The mailbox looks by itself without push ([WIDGET.md](WIDGET.md#the-look-on-the-iphone)). Never set `MAILBOX_LOOK_MINUTES` for a store build; a production build with it is refused.
- What each way needs (Apple's pages read on 2026-12-30):

| | Simulator | Own iPhone, free Apple account | TestFlight and App Store |
|---|---|---|---|
| Cost | $0 | $0 | [99 USD a year](https://developer.apple.com/programs/whats-included/) |
| Signing | None | Personal, [runs out after 7 days](https://developer.apple.com/support/compare-memberships/); 3 devices, 10 app ids, of which the app takes two | Through EAS |
| [App Groups and Keychain sharing](https://developer.apple.com/help/account/reference/supported-capabilities-ios/) | Work without an account | Allowed | Allowed |
| Push (not used) | – | Not allowed | Allowed |
| Declared age range, which the app uses | – | **Not in Apple's table**, so signing the whole app this way is not proven | To be confirmed with an account |
| Tried | Yes ([QA_RESULTS.md](QA_RESULTS.md)) | No | No |

- Requirements: Xcode 26 and iOS 26 SDK, age rating questions, App Privacy, export compliance.
- Export compliance: the app declares only exempt encryption (HTTPS, Keychain, and SQLCipher built on Apple's own cryptography). The owner confirms this at upload.
- TestFlight: `npx eas-cli submit --platform ios`, then add internal testers in App Store Connect.

## Before the repository turns private again
1. No phone run may be queued or running under *Actions*.
2. Never use "Re-run" on a phone run of a commit older than `45ba746` (24 December 2026, 09:17 Pacific). GitHub allows it for 30 days, until about 2027-01-24, and it could cost up to $9.02.
3. In GitHub's billing settings, keep the Actions budget at $0 with "Stop usage when budget limit is reached" on (without it the budget only sends an email), and the cache limit at 10 GB.
4. Afterwards try one phone run by hand, Android first (at most $0.72 of the $12 a month), with the box `use_included_minutes` ticked. An iPhone run costs at most $4.71.

What was public can live on in copies (forks) that others made.

## For the reviewers
Reviewers cannot read emailed codes. Make the one account that may have a password as described in `DATABASE.md`, "Review account": join in
the app first, then run the SQL there. Set `EXPO_PUBLIC_REVIEW_EMAIL` to its address before building, connect it to a second made-up
account with a few letters, and give the password only in the store's review form. Walkthrough: `STORE_LISTING.md`.

## Versions
Raise `version` in `app.config.ts` for each release. EAS raises the build numbers.
Before every release: `npm run check`, `npm run test:db`, device flows, and "What blocks a release" in `KNOWN_LIMITATIONS.md`.

Then check the app switcher by hand with the release build, on Android 7, 8, 9, 10, 11, 13, 14, 15 and 16 and on an iPhone, and on 12, which has not been run yet. Open a letter, go to the
switcher by button, by Home and by a slow swipe, and come back. Hold the swipe for a moment, too. Do it in the light and the dark theme, with a dialog open and with the keyboard open, and on an iPad,
there also with two windows of the app if it allows them. The words must be readable before you leave. Expected: blank paper, then the letter again. The known gaps are in [KNOWN_LIMITATIONS.md](KNOWN_LIMITATIONS.md); a letter that
shows anywhere else is a defect. The journeys can't run on Android 7, 9 and 10 ([TESTING.md](TESTING.md)): send and open a letter there by hand.
