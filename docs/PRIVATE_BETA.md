# Private beta on a hosted server (plan, not started)

For 2 to 10 invited people in different places. It needs accounts and, for a domain, about $1 a month, so **nothing here is done without the
owner's go-ahead**. The home-network pilot ([PILOT.md](PILOT.md)) comes first. Prices and terms were read on the vendors' pages on 2026-12-23.

## What changes compared with the pilot at home
| | At home | Hosted |
|---|---|---|
| Connection | Wi-Fi, not encrypted | HTTPS everywhere |
| Sign-in codes | Mailbox on the computer | Real email: needs a sender and a domain |
| Who can read the letters | The computer's owner | Whoever has the hosting account; the host itself |
| Backups | At every start and stop | Yours to make on the free plan; daily on the paid one |
| App | Android, for one address | Android for everyone; iPhone needs an Apple membership |

## The cheapest honest setup
| Part | Choice | A month | Catch |
|---|---|---|---|
| Server | Supabase Free, US region | $0 | No backups. Pauses after a week of little use. 500 MB is far more than enough |
| Domain | Any registrar | about $1 | Without one, no sender delivers to other people's addresses |
| Email | Resend Free (100 a day) or Cloudflare to verified addresses | $0 | Supabase's own sender reaches only the project's team, and new free projects can't change its mail text, which our code needs |
| CAPTCHA | Cloudflare Turnstile | $0 | |
| Policy pages | Any static host | $0 | |
| Android app | Built on this computer, sent as a file | $0 | People must allow installation from outside the store |
| iPhone app | TestFlight | $8.25 ($99 a year) | Optional |

If nobody will look after the nightly backup, take Supabase Pro for $25 instead. That is the one safeguard not to save on.

## Steps
1. **Owner:** decide who takes part (13 or older; no strangers), and open the accounts for Supabase, the domain, the email sender and Cloudflare. Use
   two-step sign-in on each.
2. Follow [DEPLOYMENT.md](DEPLOYMENT.md), parts 1 and 2, on one project. Skip parental consent; age 12 stays closed.
3. Schedule the daily clean-up **and** a nightly backup kept for seven days, encrypted, not on the server's own account. Restore one
   before inviting anybody ([RECOVERY.md](RECOVERY.md)).
4. Run the database checks and the sign-in checks of `RECOVERY.md` against the hosted project, with made-up people. Then delete those people.
5. Build the app in the `preview` variant with the hosted address: `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY=… npm run build:android:test -- https://<project>.supabase.co`,
   with the site address and the Turnstile site key set. The build then refuses unencrypted connections by itself.
6. Tell everyone in writing: it is a test, letters are not end-to-end encrypted, who can read them, when it ends, how to delete an account.
7. Reports: name one person who looks every day, and switch on the alert.
8. After two to four weeks ask: Did you miss a letter? Did the silence bother you? What would you be sad to lose? Then decide about an optional
   notice when letters arrive.

## Stop rules
End the beta, or pause sign-ups, if a backup can't be restored, if anyone sees another person's letters, if codes stop arriving, or if somebody
under 13 takes part.

## From the home pilot to the hosted beta
The pilot's letters can move: back up the pilot, restore into the empty hosted project before anyone signs up, and let people sign in with the same
address. The addresses must be real ones then. This move has not been tried. Starting fresh is simpler.

## Before more than ten people, or anyone unknown
Everything in [KNOWN_LIMITATIONS.md](KNOWN_LIMITATIONS.md), "What blocks a release", applies.
