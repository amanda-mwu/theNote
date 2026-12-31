# The Note

*Leave a little something.*

A private app for iPhone and Android to leave a note or a question for someone you already know. They open it in their own time,
and nobody is told when. No read receipts, no online status, no deadlines, no streaks, no ads.

**State:** see [docs/PROGRESS.md](docs/PROGRESS.md). Not published in any store yet.

**Not end-to-end encrypted:** whoever runs the server can read the letters. In the pilot at home that person can also sign in as either of the two people. It is no place for
sensitive letters.

## Run it on this computer

You need Node 24, Docker and the [Supabase CLI](https://supabase.com/docs/guides/local-development/cli/getting-started).

```sh
npm ci
supabase start          # local database, sign-in and mail catcher
supabase db reset       # tables, rules and made-up test people
cp .env.example .env.local
supabase status         # copy the publishable key into .env.local
npm run web             # quick preview in the browser
```

Sign in as `mina@example.com` or `theo@example.com`. The code arrives in the local mail catcher at <http://127.0.0.1:55324>.
The browser is only a preview: its storage is not encrypted and it has no notifications.

## Run it on a phone

| Phone | How |
|---|---|
| Android emulator | `npm run build:android:test`, then `adb install -r dist/app-release.apk` |
| Two real Android phones at home | Three scripts, no accounts, no cost: [docs/PILOT.md](docs/PILOT.md). It uses a server of its own, not the development one |
| iPhone simulator | On a Mac: `npm run ios`. Without one, GitHub builds it and plays the journeys: with every change to the app while the repository is public, only when started by hand while it is private (`.github/workflows/ios.yml`) |
| A real iPhone | Needs a Mac with Xcode and an Apple account; the App Store needs the paid program. Never tried, see [docs/RELEASE.md](docs/RELEASE.md) |

The Android build runs in Docker, because native paths are too long for Windows. The app does not run in Expo Go: it uses an
encrypted database that Expo Go doesn't have.

## Check it

`npm run check` runs types, lint and the app tests; `npm run test:db` the database tests. All of it is in [docs/TESTING.md](docs/TESTING.md).

## Where things are

| Folder | What |
|---|---|
| `src/app` | Screens, one file per route |
| `src/features` | Larger parts of screens |
| `src/ui`, `src/art` | Design system and original artwork |
| `src/data`, `src/state` | Encrypted storage, sync, outbox, session |
| `src/domain` | Limits, catalogues, errors, text and age rules |
| `supabase` | Tables, access rules, functions, emails |
| `site` | Public pages: privacy, terms, guidelines, support, account deletion |
| `tests`, `.maestro` | Automated tests and phone journeys |

## See it

All main screens and journeys in light and dark: open [docs/gallery/index.html](docs/gallery/index.html) in a browser.

## Go on with the work

1. Read [docs/PROGRESS.md](docs/PROGRESS.md): where things stand, and what comes next. `CLAUDE.md` holds the rules of the project.
2. `npm ci`, `supabase start`, `supabase db reset`, then `npm run check` and `npm run test:db`. Everything should pass before you change anything.
3. Server changes: a new file in `supabase/migrations`, never an edit of an old one once a pilot is in use; then [docs/CONTRACT.md](docs/CONTRACT.md).
4. Run what [docs/TESTING.md](docs/TESTING.md) names for the part you changed, update the documents, commit to `main`.

## Read more

[Product](docs/PRODUCT.md) · [Architecture](docs/ARCHITECTURE.md) · [Server contract](docs/CONTRACT.md) · [Database](docs/DATABASE.md) ·
[Design system](docs/DESIGN_SYSTEM.md) · [Home screen widget](docs/WIDGET.md) · [Security](docs/SECURITY.md) · [Privacy](docs/PRIVACY.md) · [Child safety](docs/CHILD_SAFETY.md) ·
[Moderation](docs/MODERATION.md) · [Testing](docs/TESTING.md) · [Test results](docs/QA_RESULTS.md) · [Known limitations](docs/KNOWN_LIMITATIONS.md) ·
[Reviews](docs/AGENT_REVIEWS.md) · [Decisions](docs/DECISIONS.md) · [Deployment](docs/DEPLOYMENT.md) · [Release](docs/RELEASE.md) ·
[Recovery](docs/RECOVERY.md) · [Pilot at home](docs/PILOT.md) · [Hosted beta](docs/PRIVATE_BETA.md) · [End-to-end encryption](docs/E2EE_ASSESSMENT.md) ·
[Requirements](docs/REQUIREMENTS_MATRIX.md) · [Costs](docs/OPERATING_COSTS.md) · [Store listing](docs/STORE_LISTING.md)
