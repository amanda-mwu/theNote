# The Note

A private mobile app for leaving someone a note or a question they open in their own time.
Expo SDK 58 (React Native 0.88, TypeScript strict, Expo Router) + Supabase (Postgres 17). npm only.

- Start with `docs/PROGRESS.md` (checkpoint, next action), then `docs/CONTRACT.md` (server ⇄ app agreement).
- Product rules that are never negotiable: no read receipts, presence, typing indicators, deadlines, streaks, scores,
  directories, ads or reminders to reply. Nothing may let a sender infer what a recipient did.
- The app never writes tables; it calls the functions in the contract. Permissions are enforced in the database.
- One source of truth: limits, catalogues, errors in `src/domain`; colours, type, spacing in `src/ui/theme`; artwork in `src/art`.
- Local data lives in the encrypted SQLite database (`src/data`). Never log letter text, codes or tokens.
- Colours or fonts are never written inline in screens. Touch targets are at least 48. Test at 200% text.
- Local Supabase uses ports 553xx, project id `the-note`. Other Supabase and Docker containers on this machine are not ours.
- Web is a development preview only; iOS and Android are the products.
- Commit to `main`, no pull requests, no force pushes, no secrets, no real people's data, no tool attribution.
