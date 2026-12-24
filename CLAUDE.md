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

## Permanent decisions of the owner (2026-12-23)
- **Text only.** People can write notes, questions, answers, plain-text drafts, display names and private nicknames, with any Unicode and emoji.
  Never: images, own profile pictures, audio, video, GIFs, attachments, own stationery, embedded media, link previews, rich text.
- **All artwork ships inside the app** or is drawn by it. The database stores only the identifiers of a chosen style. No storage buckets, no uploads.
- **Money:** database, file storage and the pilot at home cost $0 a month. Supabase Free as long as it carries. Grow only with measured demand. No upgrade,
  subscription or other charge without the owner's explicit yes. Never save on security, reliability or a person's way back to their letters.
- **Letters are never deleted or expired to save space.** One stored letter, and a small private row for each of the two people.
- **The pilot is for invited adults.** The intended audience stays 12 to 35; age 12 stays closed in production.
- **The repository is private and stays so.** GitHub includes $12 of computing a month: Linux $0.006 a minute, Mac $0.062. So push finished work, not
  every step, and start the iPhone run by hand only.

## Confidentiality and learning
Both hold at once; this replaces the earlier rule against global agent memory in the briefs of this project.
- **Stays in this project:** its concepts, people, letters, credentials, architecture and every detail that would identify it. Project facts go into these
  documents.
- **Goes into the global learning process:** universal engineering lessons, methods, general failure patterns and performance figures, as
  `~/.claude/agent-learning.md` and the ledger in `~/.claude/agent-growth/GROWTH-REPORT.md` prescribe. Lessons name no project, path, commit or figure of it.
  Ledger rows carry a neutral project label, the role, the kind of work and counts. (The automatic log stores the folder's name; that is accepted.)
- Agents write only their own memory; the main session writes the ledger. Guards and credential rules stay as they are.
