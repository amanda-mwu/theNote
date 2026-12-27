# Architecture

```
src/app, src/ui      screens and components; import only from @/data
src/data/index.ts    public hooks, actions and types (documented at the top of the file)
src/state            runtime.ts  which account is open       hooks.ts, actions.ts  React side
                     app.ts      wires the real platform parts together
                     mailbox.ts  what the widget of the home screen shows (docs/WIDGET.md)
src/data             scope.ts    one account: sync, sending, reading
                     outbox.ts   everything waiting for the server
                     letters.ts, search.ts, drafts.ts, settings.ts   the local tables
                     vault.ts, db.ts, migrations.ts                  opening and wiping databases
                     auth.ts, api.ts, client.ts                      the server (docs/CONTRACT.md)
                     platform/   native parts, each with a `.web.ts` stand-in
src/domain           limits, catalogues, errors, types shared with the server contract
```

## Text only, and what is stored where
People write plain text; there are no uploads, media or link previews, and no storage buckets. All artwork is in the app, and the database keeps only
the identifiers of the chosen paper, envelope, stamp, seal and avatar.

| On the phone only | On the server |
|---|---|
| Drafts, unsent letters, the search text, what is on the screen, artwork | Account, connections, sent notes, questions and answers, each person's own marks, preferences, safety records |

Each letter exists once on the server, with one small private row for each of the two people. Putting a letter away or marking it never copies it.

## Local data
- One SQLCipher database per account, `note-<user id>.db`, with a random 256-bit key in the Keychain or Android Keystore
  (this device only, never in a backup). Opening checks `PRAGMA cipher_version` and fails without SQLCipher in every native
  build; there is no unencrypted fallback. A file whose key is lost is deleted and filled again by sync.
- All access goes through one connection and one queue. `withExclusiveTransactionAsync` is not used: it opens a second
  connection without the key.
- Signing out, a withdrawn consent, a deleted profile and another person signing in delete the key first and then the file. The
  list of accounts on the device is kept in secure storage, so an interrupted wipe is finished at the next launch. A wipe tries every
  key and file even when one fails, and an account whose wipe has begun is not opened again before it is complete. A session ended
  from another device counts as signing out, which also removes drafts and unsent letters. A suspended account is only closed.
- A reply that arrives after a switch finds its database closed. Server calls name the user they are for and are refused locally
  when someone else is signed in.
- The session is longer than secure storage allows per item, so it is split; a manifest written last makes the change atomic.
- iOS keeps keychain items after an app is deleted. A marker file tells a new installation to discard them.

## Sending and sync
- An outbox row is written in the same transaction that removes the draft, and removed in the one that stores the server's
  answer. The letter id is the idempotency key, so killing the app at any point leads to one letter.
- `offline`, `unknown` and `rate_limited` are retried after 5 s, doubling to 15 minutes (rate limit: 1 minute to 1 hour). Ten
  `unknown` in a row, or any other refusal, become "needs attention" with the text kept. Problems of the whole account stop the queue
  and are looked into by the session.
- Letters to one person leave in the order they were written; other people's letters and items that need attention hold up nothing.
  "Send now" sends the earlier ones first. A pause longer than the longest possible one comes from a wrong clock and is ignored.
- Connecting again makes a new connection id, so a letter also keeps the person's user id. Only when the person sends it again, or takes
  it back, does it move to the new connection. The letter id stays the same.
- Taking back a letter that may have arrived first asks the server. Without an answer the letter stays where it is. If the server doesn't have it
  although an earlier try ended without an answer, `maybeArrived` says so. An answer goes below a draft that exists for its question.
- People under 13 (and accounts whose age is not known yet) never have letters waiting: they are tried once, now.
- Changes to a letter, a person or preferences are one row each. The server's values stay untouched in `letters` and in the
  snapshot; the view `letters_now` puts unsent changes on top. A refused bookmark falls back to the server's value.
- All requests that touch local data share one lane, so an older reply cannot overwrite a newer one. Sync pages release it in between.
- Each page is stored together with its cursor. Removed ids are remembered, so a late reply cannot bring a letter back.

## Search
Text is folded (case, accents, width, composition) and stored next to the letter; queries are matched with `instr`, so %, _ and quotes
have no meaning. With 10,000 letters: under 20 ms per query in Node on a desktop (`tests/data/search.test.ts` prints it), and 0.1 s after typing
on a virtual Android phone, including the test tool ([QA_RESULTS.md](QA_RESULTS.md)).

## Signing in
- The age question comes first. An answer under 13 stays in secure storage until that birthday, also after signing out.
- Asking for a code gives the same result for every address. Only connection, rate and address-format problems and a failed
  security check are shown.
- With `EXPO_PUBLIC_CAPTCHA_SITE_KEY`, `src/data/captcha.ts` gets one Turnstile token for every code request and password sign-in.
  `CaptchaGate`, mounted around the screens, runs the check in a web view under the public site's address and shows it only when the person
  has to do something. No token, a refused one, 30 silent seconds and Cancel all end in `check_failed`; nothing is sent without a token.
  Checking a code needs none. Without the key the web view's code never runs. The web preview cannot do the check.
- For the address in `EXPO_PUBLIC_REVIEW_EMAIL` the code step accepts that account's password, for store reviewers. Lint refuses
  every other use of passwords in `src`.
- A guardian is linked only after the person agreed: `useSession().enrollments`, then `createProfile` or `acceptGuardian`.
- The store's age signal is read when an account opens. Only a real upper bound is reported; after a "no" the system question
  is not repeated for 30 days.
- Upper bounds are inclusive: under 13 is 12 at most, in
  [Apple's sandbox table](https://developer.apple.com/documentation/storekit/testing-age-assurance-in-sandbox) and in
  [Google's fields](https://developer.android.com/google/play/age-signals/understand-age-signals-responses). Apple's page for
  `upperBound` reads differently, so on iOS a bound equal to one of our gates (13, 18) counts as one year less. Leave the Play
  Console's custom age ranges off, or set them to 13 and 18; other ranges can mix 12 and 13. Apple may keep reporting the old range
  for up to a year after a birthday, so a new 13-year-old can be locked as a child; an appeal lifts that.

## Builds
- `APP_VARIANT` is `development`, `preview` or `production`, with one app id each. A production build is refused without real public values.
- The browser version is a development preview: database in memory, session in local storage. Its files throw in a native build and
  production builds leave the platform out.
- iOS export compliance: `ITSAppUsesNonExemptEncryption` is `false` because all cryptography there is Apple's own (HTTPS, Keychain, and
  CommonCrypto inside SQLCipher). Android bundles OpenSSL for SQLCipher. The account owner confirms this answer when submitting.

## Tests
`npm test` runs the data layer on real SQLite with a small stand-in for the server. `tests/data/live.test.ts` runs against
`supabase start` and reports itself as skipped when that is not running. SQLCipher, secure storage, notifications and the store age
signal are only exercised on a device.
