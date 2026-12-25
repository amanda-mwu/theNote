# Private beta on a hosted server (plan, not started)

For 2 to 10 invited adults in different places. It needs accounts, so **nothing here is done without the owner's go-ahead**. The home-network pilot ([PILOT.md](PILOT.md)) comes first. Prices and terms were read on the vendors' pages on 2026-12-23.

## What changes compared with the pilot at home
| | At home | Hosted |
|---|---|---|
| Connection | HTTPS with the pilot's own certificate, inside the home network | HTTPS everywhere |
| Sign-in codes | Mailbox on the computer | Real email: needs a sender |
| Who can read the letters | The computer's owner | Whoever has the hosting account; the host itself |
| Backups | Automatic, on the computer | Yours to make on the free plan; daily on the paid one |
| App | Android, for one address | Android for everyone; iPhone needs an Apple membership |

## Two ways that cost $0
| | A. The home server over a private network | B. Supabase Free |
|---|---|---|
| How | Both phones and the computer join a private network such as [Tailscale](https://tailscale.com/pricing) (free for up to 6 people, not for business). Nothing is open to the internet | A hosted project in a US region |
| Accounts to open | Tailscale | Supabase, Turnstile |
| Sign-in codes | Mailbox on the computer: its owner passes the code on | Real email. For a handful of people an ordinary mailbox of the owner can send it ([own SMTP sender](https://supabase.com/docs/guides/auth/auth-smtp), 30 an hour) |
| Works when | The computer is on. Written letters wait on the phone until then | Always, but may pause after a week of little use; a warning comes a week before. It can be started again for a year |
| Backups | Automatic, on the computer; set up a copy elsewhere once | None by the host. Somebody makes an encrypted dump every day; our scripts cannot do that yet for a hosted project ([RECOVERY.md](RECOVERY.md#hosted-project)) |
| Who can read the letters | The computer's owner | Whoever has the hosting account, and the host |
| App | One Android build for the fixed private address | Android; iPhone needs an Apple membership ($8.25 a month) |
| Tried so far | Not the private network: it needs the owner's account | No. The app has never run against hosted Supabase |

**Recommendation:** A for two people, because everything but the private network is already tested. B when more people join or the computer cannot stay on.

Optional: a domain (about $1 a month) with Resend Free, so that codes come from their own address; and Supabase Pro ($25).
The daily backup is the one safeguard not to save on: if nobody looks after one of our own, Pro is required, not optional. Supabase's own sender is no way out: it reaches only the project's team.

## Steps for way B
1. **Owner:** decide who takes part (adults; no strangers), and open the accounts for Supabase, the email sender and Cloudflare. Use
   two-step sign-in on each.
2. Follow [DEPLOYMENT.md](DEPLOYMENT.md), parts 1 and 2, on one project. Admit invited adults only: the two switches in [DATABASE.md](DATABASE.md#private-registration).
3. Schedule the daily clean-up **and** a nightly backup kept for seven days, encrypted, not on the server's own account. Restore one
   before inviting anybody ([RECOVERY.md](RECOVERY.md)).
4. Two things can only be checked there: that the switches of the hosted sign-in service match `supabase/config.toml` (no passwords, 8-digit codes, own mail text,
   session times), and that visitors have no rights to any function. Do both before the first real person.
   Then run the database checks and the sign-in checks of `RECOVERY.md` against the hosted project, with made-up people. Then delete those people.
5. Build the app in the `preview` variant with the hosted address: `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY=… npm run build:android:test -- https://<project>.supabase.co`,
   with the site address and the Turnstile site key set. The build then refuses unencrypted connections by itself.
6. Tell everyone in writing: it is a test, letters are not end-to-end encrypted, who can read them, when it ends, how to delete an account.
7. Reports: name one person who looks every day, and switch on the alert.
8. After two to four weeks ask: Did you miss a letter? Did the silence bother you? What would you be sad to lose? Then decide about an optional
   notice when letters arrive.

## Stop rules
End the beta, or pause sign-ups, if a backup can't be restored, if anyone sees another person's letters, if codes stop arriving, or if somebody
under 18 takes part.

## From the home pilot to the hosted beta
The pilot's letters can move: back up the pilot, restore into the empty hosted project before anyone signs up, and let people sign in with the same
address. The addresses must be real ones then. This move has not been tried. Starting fresh is simpler.

## Before more than ten people, or anyone unknown
Everything in [KNOWN_LIMITATIONS.md](KNOWN_LIMITATIONS.md), "What blocks a release", applies.
