# Operating costs

US dollars per month. Prices were read on the vendors' own pages on **2026-12-23**. Two reviews worked independently of each other; where they
differ, the range is shown. Sizes are measured, usage is assumed: there are no users yet.

## The short answer

| Registered people | Monthly / daily active | Must pay | Sensible extra | Moderation time |
|---:|---|---:|---|---|
| **2, at home** ([PILOT.md](PILOT.md)) | 2 / 2 | **0** | – | none |
| **2, hosted** ([PRIVATE_BETA.md](PRIVATE_BETA.md)) | 2 / 1–2 | **1** | 25 if nobody looks after backups | none |
| **10** | 6–10 / 2–5 | **1** | 25, same reason | on demand |
| **100** | 35–60 / 7–21 | **34** | – | 5 h |
| **1,000** | 350–600 / 70–210 | **34** | 20 for email on busy days | 5–6 h |
| **10,000** | 3,500–6,000 / 700–2,100 | **35–60** | 100 for point-in-time recovery | 7–13 h |
| **100,000** | 35,000–60,000 / 7,000–21,000 | **88–116** | 100–250 (recovery, bigger server, monitoring) | 23–80 h |

- Included from 100 people on: Supabase Pro 25, Apple 8.25 ($99 a year), domain 1. For ten or fewer people, add 8.25 if someone uses an iPhone.
- Once: Google Play, $25.
- If moderation is paid at $30 an hour: about 150 a month up to 1,000 people, 200–375 at 10,000, 675–2,400 at 100,000. A first look within four
  hours every day needs a second person, however few the hours.
- **Not priced:** a lawyer, insurance, a parental consent provider (only if age 12 opens; $0.50–2.00 a check is a guess).

**People cost more than servers at every public size.**

## What is needed, and what is not yet

| | |
|---|---|
| **Must have, hosted** | Own email sender and a domain (Supabase's own sender reaches only the project's team). A backup somebody makes and has restored once |
| **Must have, public** | Supabase Pro (daily backups, never pauses), CAPTCHA, daily clean-up, report alert, moderator and second person, developer accounts, legal review |
| **Free is enough** | Turnstile; Resend up to 3,000 emails a month and 100 a day; Expo, 15 Android and 15 iPhone builds a month; static pages; GitHub's Mac runners while the repository is public |
| **Optional, later** | Point-in-time recovery, bigger server (after a load test), paid builds |
| **Too early** | Error monitoring (the app has none, and adding it changes the privacy forms), a paid staging project, a custom API domain |

Not to be cut: backups with a practised restore, CAPTCHA, the clean-up, the report alert, moderation time, legal review.

**A possible jump:** `KNOWN_LIMITATIONS.md` asks for written security assurances from the vendors. Supabase's data agreement comes with the terms,
but its SOC 2 report only with the Team plan, $599 a month. Ask the lawyer early whether the agreement is enough.

## Prices

| Item | Price | Catch |
|---|---|---|
| [Supabase Free](https://supabase.com/pricing) | 0: 50,000 active people, 500 MB, 5 GB traffic | No backups; [pauses](https://supabase.com/docs/guides/platform/free-project-pausing) after a week of little use |
| Supabase Pro | 25, with 10 of server credit: 100,000 active people, 8 GB, 250 GB traffic, 7 daily backups | Then 0.00325 a person, 0.125/GB stored, 0.09/GB traffic |
| [Server size](https://supabase.com/docs/guides/platform/compute-and-disk) | Micro 10, Small 15, Medium 60, Large 110 | |
| [Point-in-time recovery](https://supabase.com/docs/guides/platform/backups) | About 100 for 7 days | Replaces the daily backups |
| [Resend](https://resend.com/pricing) | Free as above; 20 for 50,000 | Needs a domain |
| [Amazon SES](https://aws.amazon.com/ses/pricing/) | 0.10–0.16 per 1,000 | Depends on the account type; more to set up |
| [Turnstile](https://developers.cloudflare.com/turnstile/plans/) | 0 | |
| [Expo builds](https://expo.dev/pricing) | Free as above; Starter 19 | Free builds wait in a queue |
| [GitHub Actions](https://docs.github.com/en/actions/reference/runners/github-hosted-runners) | 0 for a public repository | A private one has a monthly allowance; Mac minutes cost the most |
| [Apple](https://developer.apple.com/programs/whats-included/), [Google Play](https://support.google.com/googleplay/android-developer/answer/6112435) | 99 a year, 25 once | New personal Google accounts need 12 testers for 14 days |
| Domain | About 10–15 a year | From price lists of third parties |

## How the volumes come about

| | Value | From |
|---|---|---|
| Monthly active | 35–60% of registered people | Assumed. 60% is the careful value for cost, 35% the likelier one |
| Daily active | 20–35% of those | Assumed |
| Letters | 8–10 per active person a month, 30 at most | Assumed |
| A letter on the server | **2 KB** with both mailbox rows, indexes and one answer in four; 4.4 KB for the longest letter with the longest answer | Measured with 20,000 made-up letters |
| Account and sign-in records | 5–10 KB a person, plus 40 KB for each daily active one | Estimated |
| Traffic | 4–5 KB a sync, 50 KB a day in use | 1.5 KB measured locally, the rest estimated |
| Emails | 0.2–0.43 per registered person a month | Assumed; only sign-in codes |
| Reports | 0.2–0.5% of active people, 15 minutes each, plus 5 hours of daily looks | Assumed |

| Registered | Letters a month | Database after a year | Traffic a month | Emails a month |
|---:|---:|---|---|---|
| 2 | 20 | under 4 MB | 3 MB | under 10 |
| 10 | 60–80 | 2–10 MB | 3 MB | 2–15 |
| 100 | 280–600 | 10–96 MB | 20–32 MB | 20–43 |
| 1,000 | 2,800–6,000 | 0.1–1 GB | 0.2–0.3 GB | 200–430 |
| 10,000 | 28,000–60,000 | 1–10 GB | 2–3 GB | 2,000–4,300 |
| 100,000 | 280,000–600,000 | 8–96 GB | 18–32 GB | 20,000–43,000 |

Letters are kept until people delete them, so storage grows every year; at 100,000 people each further year costs a few dollars more a month.

## What changed against the first estimate
It named $222–267 at 10,000 people and $454–904 at 100,000. That included error monitoring, paid builds and a large server that nothing measured
supports, point-in-time recovery from 10,000 people on, and consent checks for age 12, which is closed.
