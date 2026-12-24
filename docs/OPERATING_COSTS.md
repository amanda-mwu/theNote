# Operating costs

US dollars per month. Prices were read on the vendors' own pages on **2026-12-23**. Sizes are measured, usage is assumed: there are no users yet.

## The short answer
**A pilot costs nothing. Going public costs $34 a month, for safety and the stores, not for space.** With moderate use, about 2,200 registered people fit
into the free plan's database for two years; if everyone writes ten times as much, about 300.

| Registered people | Active a month | Mandatory infrastructure | Optional | People's time |
|---:|---:|---|---|---|
| **2, at home** ([PILOT.md](PILOT.md)) | 2 | **0** | – | none |
| **2, in different places** ([PRIVATE_BETA.md](PRIVATE_BETA.md)) | 2 | **0** | 25 if nobody looks after backups; domain 1 | none |
| **10, invited** | 4–6 | **0–1** | the same | on demand |
| **50, invited** | 18–30 | **0–1** | the same | on demand |
| **100, public** | 35–60 | **34** | – | 5 h |
| **500** | 175–300 | **34** | – | 5 h |
| **1,000** | 350–600 | **34** | 20 for email on busy days | 5–6 h |
| **5,000** | 1,750–3,000 | **34** | the same | 6–9 h |
| **10,000** | 3,500–6,000 | **35–60** | 100 for point-in-time recovery | 7–13 h |

- 34 = Supabase Pro 25, Apple 8.25 ($99 a year), domain 1. Being public is what makes Pro mandatory: the free plan makes no backups and pauses when idle.
  Android only: 26. A hosted pilot with an iPhone adds 8.25. Once: Google Play, $25.
- **Time and advice are separate from infrastructure.** Paid moderation at $30 an hour is about 150 a month up to 1,000 people and 200–375 at 10,000. A first
  look within four hours every day needs a second person. A lawyer, insurance and a parental consent provider (only if age 12 opens) are not priced.
- Above 10,000 people measure again. The last estimate for 100,000 was 88–116; nothing is tested at that size.

## How long the free plan lasts
The three ways of using the app are assumed; the bytes for each letter, account and hour are measured ([DATABASE.md](DATABASE.md#size-and-speed)).

| For each active person | Light | Moderate | Heavy |
|---|---:|---:|---:|
| Active a month, of those registered | 35 % | 50 % | 60 % |
| Letters written a month, and their size | 4 short | 10 medium | 40 long |
| Hours of use a month; opened a day | 10; 1 | 50; 5 | 150; 15 |
| **The database grows a month by** | 4 KB | 14 KB | 102 KB |
| Sign-in records and counters, removed after 30 to 90 days | 16 KB | 77 KB | 233 KB |
| Traffic a month | 0.1 MB | 0.5 MB | 1.5 MB |

Each registered person takes another 6 KB once (account, three shared connections, a second device). An empty hosted project already has 40–60 MB; 60 is used
here. Everyone is assumed to join on the first day, which is the careful case. For two people, both are assumed active.

**Database: light / moderate / heavy.** Bold is more than the 500 MB of the free plan.

| Registered | 1 month | 6 months | 12 months | 24 months |
|---:|---|---|---|---|
| 2 | 60 / 60 / 61 MB | 60 / 60 / 62 MB | 60 / 60 / 63 MB | 60 / 61 / 65 MB |
| 10 | 60 / 60 / 62 MB | 60 / 61 / 65 MB | 60 / 61 / 68 MB | 60 / 62 / 75 MB |
| 50 | 61 / 62 / 70 MB | 61 / 64 / 85 MB | 61 / 66 / 102 MB | 62 / 70 / 137 MB |
| 100 | 61 / 65 / 80 MB | 62 / 68 / 109 MB | 63 / 72 / 144 MB | 65 / 80 / 214 MB |
| 500 | 66 / 85 / 159 MB | 70 / 101 / 305 MB | 74 / 121 / 480 MB | 83 / 161 / **831** MB |
| 1,000 | 73 / 109 / 258 MB | 80 / 143 / **550** MB | 88 / 182 / **901** MB | 106 MB / 262 MB / **1.6 GB** |
| 5,000 | 123 MB / 307 MB / **1.0 GB** | 159 MB / 473 MB / **2.5 GB** | 202 MB / **671 MB** / **4.2 GB** | 289 MB / **1.0 GB** / **7.6 GB** |
| 10,000 | 185 MB / **554 MB** / **2.0 GB** | 257 MB / **885 MB** / **4.8 GB** | 344 MB / **1.3 GB** / **8.3 GB** | **518 MB** / **2.0 GB** / **15.1 GB** |

| Registered | Traffic a month | Sign-in emails a month |
|---:|---|---|
| 2 | up to 2 MB | up to 1 |
| 10 | under 1 / 2 / 9 MB | 1 / 2 / 3 |
| 50 | 2 / 11 / 43 MB | 4 / 9 / 15 |
| 100 | 3 / 22 / 86 MB | 7 / 18 / 30 |
| 500 | 16 / 111 / 430 MB | 35 / 88 / 150 |
| 1,000 | 31 / 223 / 859 MB | 70 / 175 / 300 |
| 5,000 | 0.2 / 1.1 / 4.2 GB | 350 / 875 / 1,500 |
| 10,000 | 0.3 / 2.2 / **8.4** GB | 700 / 1,750 / 3,000 |

- **First limit: the database.** Traffic (5 GB) follows at about 6,000 people with heavy or 23,000 with moderate use, email (3,000 a month, 100 a day) at about 10,000
  with heavy use, active people (50,000) last.
- **Registered people the free plan carries for 24 months:**

| Database at | What to do | Light | Moderate | Heavy |
|---|---|---:|---:|---:|
| 50 % | Review growth | 4,200 | 940 | 120 |
| 70 % | Investigate optimization | 6,300 | 1,400 | 190 |
| 80 % | Prepare an upgrade recommendation | 7,400 | 1,700 | 220 |
| 90 % | The owner decides | 8,500 | 1,900 | 250 |
| 100 % | The project is restricted | 9,600 | 2,200 | 285 |

- `node scripts/usage.mjs` shows where the server stands, how fast it grows and on which day each step will come. It warns two months ahead, reads only totals
  and costs nothing. The database cannot know its traffic: read that on Supabase's usage page.
- **Upgrade when** the app opens to strangers, or at 80 % with growth that will not stop. $25 then carries 8 GB: everything in the table except 10,000 people
  with heavy use after two years, who add about $1 a month. Letters are never deleted to avoid it.

## What is needed, and what is not yet

| | |
|---|---|
| **Must have, hosted** | An email sender, because Supabase's own reaches only the project's team: an ordinary mailbox (SMTP) for a handful of people, Resend with a domain beyond that. A backup somebody makes and has restored once |
| **Must have, public** | Supabase Pro (daily backups, never pauses), CAPTCHA, daily clean-up, report alert, moderator and second person, developer accounts, legal review |
| **Free is enough** | Turnstile; Resend up to 3,000 emails a month and 100 a day; Expo, 15 Android and 15 iPhone builds a month; static pages; GitHub's $12 of computing a month |
| **Optional, later** | Point-in-time recovery, bigger server (after a load test), paid builds |
| **Too early** | Error monitoring (the app has none, and adding it changes the privacy forms), a paid staging project, a custom API domain |

Not to be cut: backups with a practised restore, CAPTCHA, the clean-up, the report alert, moderation time, legal review.

**A possible jump:** `KNOWN_LIMITATIONS.md` asks for written security assurances from the vendors. Supabase's data agreement comes with the terms,
but its SOC 2 report only with the Team plan, $599 a month. Ask the lawyer early whether the agreement is enough.

## Prices

| Item | Price | Catch |
|---|---|---|
| [Supabase Free](https://supabase.com/pricing) | 0: 50,000 active people, 500 MB, 5 GB traffic | No backups. The 500 MB [hold for all projects of the organisation together](https://supabase.com/docs/guides/platform/database-size). [Pauses](https://supabase.com/docs/guides/platform/free-project-pausing) after a week of little use |
| Supabase Pro | 25, with 10 of server credit: 100,000 active people, 8 GB, 250 GB traffic, 7 daily backups | Then 0.00325 a person, 0.125/GB stored, 0.09/GB traffic |
| [Server size](https://supabase.com/docs/guides/platform/compute-and-disk) | Micro 10, Small 15, Medium 60, Large 110 | |
| [Point-in-time recovery](https://supabase.com/docs/guides/platform/backups) | About 100 for 7 days | Replaces the daily backups |
| [Resend](https://resend.com/pricing) | Free as above; 20 for 50,000 | Needs a domain |
| [Amazon SES](https://aws.amazon.com/ses/pricing/) | 0.10–0.16 per 1,000 | Depends on the account type; more to set up |
| [Turnstile](https://developers.cloudflare.com/turnstile/plans/) | 0 | |
| [Tailscale](https://tailscale.com/pricing) | 0 for up to 6 people | Not for business use |
| [Expo builds](https://expo.dev/pricing) | Free as above; Starter 19 | Free builds wait in a queue |
| [GitHub Actions](https://docs.github.com/en/billing/reference/actions-runner-pricing), private repository | [12 a month included](https://docs.github.com/en/billing/concepts/product-billing/github-actions); Linux 0.006, Mac 0.062 a minute | Beyond that it stops, or costs money if a payment method is stored and no [budget](https://docs.github.com/en/billing/concepts/budgets-and-alerts) forbids it |
| [Apple](https://developer.apple.com/programs/whats-included/), [Google Play](https://support.google.com/googleplay/android-developer/answer/6112435) | 99 a year, 25 once | New personal Google accounts need 12 testers for 14 days |
| Domain | About 10–15 a year | From price lists of third parties |

## Why the two earlier estimates differed so much

| At 10,000 people | First: 222–267 | Second: 35–60 | Now |
|---|---|---|---|
| Error monitoring, paid builds | counted | left out | Left out: optional, and the app has none |
| Point-in-time recovery, about 100 | counted | optional | Optional: daily backups come with Pro |
| Server | large, not measured | small | Small, until a load test shows otherwise |
| Consent checks for age 12 | counted | left out | Left out: age 12 is closed |
| A letter | not measured | 2 KB | 1.0 / 1.3 / 2.5 KB by length, with answers and indexes |
| Sign-in records of a daily user | not named | 40 KB, estimated | 0.9 KB for each hour of use, removed after 30 days (log) and 90 days (used tokens) |

So the difference was mostly **optional services counted as mandatory**, not another price or load. At 100,000 people (454–904 against 88–116) the reasons were
the same.

People stay the uncertain part: how many come back, how much they write, how many reports there are. After the first month of a real beta, replace the
assumptions with the figures of `usage.mjs`.
