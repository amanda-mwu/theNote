# Privacy: what we hold and why

Source for `site/privacy.html` and the store forms. Retention periods are **values to implement** in `purge_expired()`;
until the server applies them they are a plan, not a fact. Checked 2026-12-23.

## Encryption, stated honestly
Content is encrypted in transit, at rest by the host, and inside the database on the phone. It is **not end-to-end
encrypted**: the service operator can technically read stored content. Never write "only you two can read this".

## Data inventory

| Data | Why | Where | Kept | Removed by |
|---|---|---|---|---|
| Email address | Sign in | Auth (Supabase), email sender | Life of the account | Account deletion |
| Birth month | Work out the age group | In the request only, **not stored** | – | – |
| Age group and next change date | Apply age rules | Database | Life of the account | Account deletion |
| Store age signal, once built | Lower access when the store says younger | Phone; only the group is sent | Not stored raw | – |
| Display name, picture choice | Show who a letter is from | Database, connected phones | Life of the account | Account deletion |
| Notes, questions, answers, styling | The service | Database, both phones | Until both delete, or the writer's account is deleted | Either event |
| Opened, favourite, archived, later | The owner's own mailbox | Database, own phone | With the letter | Same |
| Connections, nicknames, labels, colours | Decide who can write; private organising | Database | Life of the account | Removal or deletion |
| Requests, also whom one was meant for when it could not arrive | Connect people; keep the sender from learning why | Database | 30 days | Expiry |
| Note IDs a person had before | Keep them from being given to someone else, and hide that the ID changed | Database | Life of the account | Account deletion |
| Invitations (hash only) | Connect people | Database | Valid 7 days, removed 30 days after expiry | Purge |
| Blocks | Safety | Database | Until unblocked | Unblock or deletion |
| Stamps and sending days | Unlock stamps | Database | Life of the account | Account deletion |
| Sessions: device type, times, IP address | Security, session list | Auth | Until signed out | Sign-out or deletion |
| Rate-limit counters | Prevent abuse | Database | 7 days | Purge |
| Reports with a copy of the reported letter | Safety | Database, restricted | 180 days after closing | Purge |
| Appeals | Fairness | Database, restricted | 180 days after the decision | Purge |
| Moderation audit log, no letter text | Accountability | Database, restricted | 2 years | Purge |
| Material reported to NCMEC | The law requires keeping it | Separate restricted storage | 1 year from the report ([18 USC 2258A](https://www.law.cornell.edu/uscode/text/18/2258A)) | By hand, two people |
| Guardian link, consent status, provider reference | Prove permission | Database | While the child account exists, then 3 years (lawyer to confirm) | Purge |
| Child's email before first sign-in (hash) | Match the invited child | Database | 30 days if unused | Purge |
| Pairing code for a child who has not joined | The child can tell the right guardian from a stranger | Database; shown to the guardian only | Until the child joins, five wrong tries, or 30 days | Joining or purge |
| Address of a deleted child account (keyed hash) | Leaving must not be a way around the age rules | Database | 12 months, or until a child joins with it or an age appeal is accepted. None when the guardian deletes the account | Purge |
| Child's data after consent is withdrawn | Allow a mistake to be undone | Database, no access | 30 days | Purge |
| Unused child account | Children's data may not be kept indefinitely | Database | 12 months without sign-in | Purge |
| Sign-up without a profile | Finish joining | Auth | 24 hours | Purge |
| Drafts | Writing | Phone only | Until sent, deleted or signed out | The person |
| Host logs | Security | Supabase | 7 days on Pro ([pricing](https://supabase.com/pricing)) | Automatic |
| Backups | Recovery | Supabase | 7 days on Pro (same page) | Automatic |

**Not collected:** exact birthday, contacts, location, photos, advertising identifiers, analytics events, push tokens.

## Deletion
- Deleting an account removes the profile, sessions, connections, preferences, stamps and every letter and answer that
  person wrote, **from both mailboxes**. Answers to their questions go with the questions.
- A phone that is offline removes its copy when it next connects.
- Reports and audit rows stay, unlinked from the profile, for the periods above. The exception is a child-safety report: it keeps
  the reported person's account id and email address (the latest one, if they changed it) for as long as the report, so they can be kept out after leaving. Backups age out in 7 days.
- When a child deletes their account, or we delete it for lack of permission or use, a keyed hash of the address stays for 12 months.
  It only stops that address from joining as a teen or adult; it cannot be turned back into the address without our key.
- Copies someone saved another way, such as a screenshot or export, are outside our control. We say so.
- People who no longer have the app use `site/delete-account.html`. The operator confirms control of the email first.

## Who can access what

| Who | Access |
|---|---|
| The person | Their own mailbox, settings and export |
| The other person | Letters sent to them; name and picture. Never opened, saved or reported state |
| Guardian of a 12-year-old | People and pending requests; pause sending, withdraw, export, delete. Tell the child the export includes what they wrote |
| Moderator | Only a reported letter. Every view is logged |
| Service operator | Technically everything in the database. Limit to named people with two-step sign-in |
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
- Check that every period above matches `purge_expired()`.
