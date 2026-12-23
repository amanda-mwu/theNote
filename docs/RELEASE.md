# Release

Official requirements checked on 2026-12-23; sources are in `CHILD_SAFETY.md` and `STORE_LISTING.md`.

## Identifiers
`app.config.ts` uses development identifiers (`dev.thenote.app`, plus `.dev` and `.preview`). Replace them with ones the owner controls
**before** the first upload: they can never change afterwards.

## Android
- Test build: `npm run build:android:test` creates an APK signed with a debug key. Good for phones, refused by Google Play.
- Store build: `npx eas-cli build --profile production --platform android` creates an app bundle signed with a key EAS makes and keeps.
- Requirements: target API 36, 16 KB pages, Data safety form, content rating, target audience, child safety standards page, account deletion link.
- A new personal developer account must run a closed test with 12 people for 14 days in a row before production.
- Internal test: upload the bundle to Internal testing, add testers by email, share the opt-in link.

## iPhone
- iPhone builds need macOS or EAS. From Windows: `npx eas-cli build --profile development --platform ios` (simulator) or `production` (signed, needs an
  Apple Developer membership).
- Requirements: Xcode 26 and iOS 26 SDK, age rating questions, App Privacy, export compliance.
- Export compliance: the app declares only exempt encryption (HTTPS, Keychain, and SQLCipher built on Apple's own cryptography). The owner confirms this at upload.
- TestFlight: `npx eas-cli submit --platform ios`, then add internal testers in App Store Connect.

## For the reviewers
Reviewers cannot read emailed codes. Create one account with a password in the dashboard, mark it with
`update auth.users set raw_app_meta_data = raw_app_meta_data || '{"review": true}' where email = '…'` and then set the password (passwords are blanked for everyone else), set `EXPO_PUBLIC_REVIEW_EMAIL` to its address,
connect it to a second made-up account with a few letters, and give the password only in the store's review form. Walkthrough: `STORE_LISTING.md`.

## Versions
Raise `version` in `app.config.ts` for each release. EAS raises the build numbers.
Before every release: `npm run check`, `npm run test:db`, device flows, and the list in `KNOWN_LIMITATIONS.md`.
