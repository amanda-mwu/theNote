# Privacy: what we hold and why

Source for `site/privacy.html` and the store forms. `purge_expired()` applies the periods, but on a hosted server **nothing runs it until the
daily job is scheduled** (`DEPLOYMENT.md`); the pilot runs it by itself. It runs once a day, so data goes at the first run after its period. Checked against the code 2026-12-23, on 2026-12-24 for what is no longer kept, and on 2026-12-26 for the mailbox on the home screen. The looks of the iPhone were added on 2026-12-30; checked against the finished code the same day.

## Encryption, stated honestly
Content is encrypted in transit, at rest by the host, and inside the database on the phone. The small record for the mailbox on the home screen is outside that database and holds no content. Content is **not end-to-end
encrypted**: the service operator can technically read stored content. Never write "only you two can read this".
It is not meant for sensitive correspondence. In the pilot at home the computer also controls the mailboxes of both people, so whoever runs it can sign in as either.

## Data inventory

| Data | Why | Where | Kept | Removed by |
|---|---|---|---|---|
| Email address | Sign in | Auth (Supabase), email sender | Life of the account | Account deletion |
| Birth month | Work out the age group | In the request only, **not stored** as typed. An answer under 13 stays on the phone | On the phone until the birthday that changes it | – |
| Age group and, under 18, the date it changes | Apply age rules. **For a minor that date reveals the month and year of birth** | Database | Life of the account | Account deletion |
| Store age signal: the highest age the store's range allows | Lower access when the store says younger | Sent to the server, not stored. When it lowers somebody, the earlier age group and its date are | Life of the account | Account deletion |
| Display name, picture choice | Show who a letter is from | Database, connected phones | Life of the account | Account deletion |
| Notes, questions, answers, styling (names of the paper, envelope, stamp and seal) | The service | Database, both phones | Until both delete, or the writer's account is deleted | Either event |
| Opened, favourite, archived, later | The owner's own mailbox | Database, own phone | With the letter | Same |
| Connections, nicknames, labels, colours | Decide who can write; private organising | Database | Until either account is deleted. After a removal or block: as long as either person has letters from the other, and at least 30 days | Account deletion or purge |
| Requests, also whom one was meant for when it could not arrive | Connect people; keep the sender from learning why | Database | 30 days | Expiry |
| Note IDs a person had before | Keep them from being given to someone else, and hide that the ID changed | Database | Life of the account | Account deletion |
| Invitations (hash only) | Connect people | Database | Valid 7 days, removed 30 days after expiry | Purge |
| Blocks | Safety | Database | Until unblocked | Unblock or deletion |
| Sessions: device type, times, IP address. On Android with the mailbox on the home screen also from looks while the app is closed, about every 4 hours, never for children. The iPhone's looks leave nothing here | Security, session list | Auth | Until signed out | Sign-out or deletion |
| Key of the mailbox on an iPhone's home screen (hash), with the session and the person it belongs to. No time of a look | Let the widget ask which picture to show, and nothing else | Database; the key itself in the phone's Keychain, for this device only | As long as the session; replaced when the app asks for a new one | Sign-out, end of the session or deletion |
| Rate-limit counters | Prevent abuse | Database | 7 days | Purge |
| Reports with a copy of the reported letter | Safety | Database, restricted | 180 days after closing, unless on hold | Purge |
| Appeals | Fairness | Database, restricted | 180 days after the decision | Purge |
| Moderation audit log, no letter text | Accountability | Database, restricted | 2 years | Purge |
| Report on legal hold: its copy, history, ids and email addresses of both people | The law requires keeping what we report to NCMEC ([18 USC 2258A](https://www.law.cornell.edu/uscode/text/18/2258A)) | Database, restricted | At least 1 year, until a moderator lifts it | Lifting the hold, then purge |
| Guardian link, consent status, provider reference | Prove permission | Database | While the child account exists, then 3 years (lawyer to confirm) | Purge |
| Child's email before first sign-in (hash) | Match the invited child | Database | 30 days if unused | Purge |
| Pairing code for a child who has not joined | The child can tell the right guardian from a stranger | Database; shown to the guardian only | Until the child joins, five wrong tries, or 30 days | Joining or purge |
| Address of a child account, or of one the store lowered to teen, once it is deleted or changes its address (keyed hash; until the account is deleted also whose earlier address it is) | Leaving must not be a way around the age rules | Database | 12 months, or until a child joins with it or an age appeal is accepted. An earlier address also only until the birthday that ends the lock. None when the guardian deletes the account | Purge |
| Address of a suspended person (keyed hash) | Keep them from joining again | Database | 2 years after the suspension or their deletion, or until the suspension is lifted | Purge |
| Child's data after consent is withdrawn | Allow a mistake to be undone | Database, no access | 30 days, then deleted at the next daily run | Purge |
| Unused child account | Children's data may not be kept indefinitely | Database | 12 months without use | Purge |
| Id of a deleted account (random) and the date, nothing else | So that restoring a backup does not bring deleted people back | Database, restricted | 35 days | Purge |
| Sign-up without a profile | Finish joining | Auth | 24 hours | Purge |
| Drafts | Writing | Phone only | Until sent, deleted or signed out | The person |
| What the mailbox on the home screen shows: whether a note, question or answer is unopened and whether more than one, its color, light or dark, a fixed sentence | Draw the widget while the app is closed | Phone only, **outside the encrypted database**, in no backup. On the iPhone the server works out the first two for a look and stores nothing. Whoever sees the home screen sees it ([WIDGET.md](WIDGET.md#what-others-can-see)) | Until the next change. Also written when no widget is in use | Signing out, another person, deletion, or the server saying that the account is suspended or the session over |
| Sign-in service's own log: address, times, may hold IP addresses | Security | Auth | 30 days, or until the account is deleted | Purge |
| Used sign-in tokens, no longer valid | Notice when somebody comes back with a stolen one | Auth | 90 days, or until sign-out or deletion of the account | Purge |
| Recovery codes (keyed hash) and the day each was made; the time of the last recovery | Get back into the account without the old mailbox | Database | Until used, replaced or removed; the time for the life of the account | The person, or account deletion |
| Address of a person invited to a private server (keyed hash) | Let only invited people in | Database | Until the account is made or the invitation is withdrawn | Use or withdrawal |
| Host logs. They also see the looks of an iPhone's mailbox: time and IP address, about six a day | Security | Supabase | 1 day on the free plan, 7 days on Pro ([pricing](https://supabase.com/pricing)) | Automatic |
| Backups of a hosted server | Recovery | Free plan: the owner's computer and a second place, encrypted. Pro: also Supabase | 7 days | Automatic once the hosted backup exists; it is not built yet |
| Backups of a private pilot, encrypted | Recovery | The owner's computer, and a second place the owner chooses | 7 days while the server runs. Longer on a disk that is not connected, or while the pilot is stopped: old ones go with the next backup | Automatic; the owner deletes them at the end |

**Not collected:** day of birth, contacts, location, photos, advertising identifiers, analytics events, push tokens.

## Deletion
- Deleting an account removes the profile, sessions, connections, preferences and every letter and answer that
  person wrote, **from both mailboxes**. Answers to their questions go with the questions.
- A phone that is offline removes its copy when it next connects.
- Reports and audit rows stay, unlinked from the profile, for the periods above. The exception is a child-safety report: it keeps
  the reported person's account id and email address (the latest one, if they changed it) for as long as the report, so they can be kept out after leaving. A legal hold keeps both people's. Backups age out in 7 days.
- A keyed hash lets the server recognise an address, not read it. When a child deletes their account, or we delete it for lack of permission or use, a keyed hash of the address stays for 12 months.
  The same goes for an account that the store's age range lowered from adult to teen, and for the earlier address when such an account changes it. Adults' earlier addresses are not kept.
  It only stops that address from joining as someone older. Whoever holds the key can still test an address they already know.
- Copies someone saved another way, such as a screenshot or export, are outside our control. We say so.
- A lost mailbox: a recovery code starts to work 7 days after it was made. Whoever has neither can't get back in; support decides nobody's identity by hand.
- People who no longer have the app use `site/delete-account.html`. The operator confirms control of the email first.

## Who can access what

| Who | Access |
|---|---|
| The person | Their own mailbox, settings and export |
| The other person | Letters sent to them; name and picture. Never whether a letter was opened, saved or reported. A warning or a removed letter can hint at a report |
| Guardian of a 12-year-old | People and pending requests; pause sending, withdraw, export, delete. Tell the child the export includes what they wrote |
| Moderator | Only a reported letter. Every view is logged |
| Service operator | Technically everything in the database. Limit to named people with two-step sign-in. In the pilot: whoever runs the computer, who can also sign in as either person |
| Supabase | Hosts the data ([data processing addendum](https://supabase.com/legal/customer-resources/data-processing-addendum)) |
| Email sender | Email address and the sign-in code |
| Cloudflare (Turnstile) | Only when asking for a code or signing in: IP address and device signals, to tell people from scripts. No email address, account or letter. Our processor for the check, but on its own account for improving Turnstile ([its terms](https://www.cloudflare.com/turnstile-privacy-policy/)) |
| Consent provider | The guardian's proof. We should receive only a result and a reference |
| Courts and police | Valid legal process only |

## Before launch
- Accept the Supabase, Cloudflare and email sender data agreements; file their written security assurances
  ([COPPA 312.8](https://www.law.cornell.edu/cfr/text/16/312.8)).
- Write the security program and name its coordinator.
- Keep letter content out of every log and crash report.
- Schedule `purge_expired()` and check its first run. Until then no period above holds.
- When a period changes, change it here, in `site/privacy.html` and `site/delete-account.html`, and in the notice to parents.
