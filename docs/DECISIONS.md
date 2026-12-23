# Decisions

| # | Decision | Why |
|---|---|---|
| 1 | Expo SDK 58 with Expo Router, one package at the repository root | Current stable release, native builds on both systems, simplest layout |
| 2 | Supabase, with every write in a database function | Permission, reward and duplicate rules sit in one transaction and cannot be skipped by a modified app |
| 3 | Notes and questions share one `letters` table with a `kind`; the answer is a separate row keyed by the question | Same rules and styling; the key makes a second answer impossible |
| 4 | The client-made letter id is the idempotency key | No separate operations table to keep in step |
| 5 | Per-person mailbox rows hold opened, favourite, archived, later | A sender has no row to read, so private state cannot leak |
| 6 | Unknown, declined and blocked requests all look pending | Prevents account discovery and spares feelings |
| 7 | Note IDs (`NOTE-7K3P9M`) for adults only; minors connect by invitation code | No unsolicited adult contact with minors |
| 8 | Age 12 needs a guardian who enrols the child's email after verified consent | No child data is collected before consent |
| 9 | Birth month only, then only the age band and next change date are kept | Data minimisation |
| 10 | Deleting an account removes everything that person wrote, for both people | Clear, and strongest for privacy; stated before confirming |
| 11 | Drafts stay on the device; no push notifications, only an optional local daily reminder | Less data collected, no pressure |
| 12 | Archive search normalises text and scans the encrypted local database | Works for every language including those without spaces; performance is measured at 10,000 items |
| 13 | QR codes carry an invitation link; the phone's own camera reads them | No camera permission needed |
| 14 | Age 12 stays fully built but unusable in production until a live consent provider is configured | The server accepts only live consent there; the owner decides when to open it |
| 15 | Store age signals may only lower an age band | State laws require using them; a signal must never unlock more |
| 16 | A child's side enters a pairing code the guardian tells them in person | A name and a partly hidden address can be imitated by a stranger |
| 17 | A keyed hash of a locked child's address is kept for 12 months after leaving | Otherwise deleting the account lifts the age lock. **The owner should confirm the period before age 12 opens** |
| 18 | Cloudflare Turnstile as CAPTCHA, optional through configuration | Slows down testing addresses for accounts; needed before launch on the hosted server |
