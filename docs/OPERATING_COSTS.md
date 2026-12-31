# Operating costs

US dollars per month. Prices were read on the vendors' own pages on **2026-12-23**. Sizes are measured, usage is assumed: there are no users yet.

## The short answer
**A pilot costs nothing. In public, only Apple's $8.25 a month and Google's $25 once must be paid. We recommend $34 a month**, because the paid database plan
takes the daily backup off one person's shoulders. No rule demands that plan just because the app is public; it becomes required at [measured points](#when-the-paid-plan-becomes-required).

| Registered people | Active a month | Required | Recommended, in total | People's time |
|---|---:|---|---|---|
| **2, at home** ([PILOT.md](PILOT.md)) | 2 | **0** | 0 | none |
| **2, in different places** ([PRIVATE_BETA.md](PRIVATE_BETA.md)) | 2 | **0** | 0–1 | none |
| **10, invited** | 4–6 | **0** | 1 | on demand |
| **50, invited** | 18–30 | **0** | 1 | on demand |
| **100, public** | 35–60 | **8** | 34 | 5 h |
| **500** | 175–300 | **8**; heavy use 33 after a year | 34 | 5 h |
| **1,000** | 350–600 | **8**; heavy use 33 after five months | 34 | 5–6 h |
| **5,000** | 1,750–3,000 | **8** with light use, else **33** within the first year | 34 | 6–9 h |
| **10,000** | 3,500–6,000 | **33**, with light use only after almost two years; heavy use up to 55 | 34–60 | 7–13 h |

- 8 = Apple 8.25 ($99 a year). 33 = Apple and Supabase Pro 25. 34 = both and a domain, 1. 55 = 34 and 20 for email, 1 for space. 60 = that and 5 for a bigger server.
- Android only: required 0, recommended 26. A hosted pilot with an iPhone adds 8.25. Once: Google Play, $25.
- "Required" counts on a daily backup of our own, which **does not exist yet for a hosted server**. Until it does and one was restored, going public needs Pro.
  The traffic of that backup can bring the 33 forward, see below.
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
The bytes were measured before giving days and collected stamps were dropped (110 bytes each), so the figures are, if anything, slightly high.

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

- **First limit: the database**, if backups are left out. Traffic (5 GB) follows at about 6,000 people with heavy or 23,000 with moderate use, email (3,000 a month, 100 a day) at about 10,000
  with heavy use, active people (50,000) last.
- **Our own daily backup is probably traffic too.** Thirty a month fit into 5 GB only while one is below about 165 MB. If a backup is as large as the data, that
  is a database of about 230 MB: after 24 months about 800 people with moderate use or 110 with heavy use. Not measured: indexes are not sent, so it should be
  less. Multiply the size of the first hosted backup by 30.
- **Registered people the free plan's database carries for 24 months,** without that traffic:

| Database at | What to do | Light | Moderate | Heavy |
|---|---|---:|---:|---:|
| 50 % | Review growth | 4,200 | 940 | 120 |
| 70 % | Investigate optimization | 6,300 | 1,400 | 190 |
| 80 % | Prepare an upgrade recommendation | 7,400 | 1,700 | 220 |
| 90 % | The owner decides | 8,500 | 1,900 | 250 |
| 100 % | Supabase may refuse all requests | 9,600 | 2,200 | 285 |

- `node scripts/usage.mjs` shows where the server stands, how fast it grows and on which day each step will come. It warns two months ahead, reads only totals
  and costs nothing. The database cannot know its traffic: read that on Supabase's usage page.
- $25 carries 8 GB: everything in the table except 10,000 people with heavy use after two years, who add about $1 a month. Letters are never deleted to avoid it.

### The mailbox on the home screen
It needs no new paid service: $0, on Android and on the iPhone. Both look about six times a day with the app closed, but not in the same way. It comes on top of the use in the tables above.

**What the free plan carries: the whole app.** Registered people after 24 months, light / moderate / heavy use, if every active person has the mailbox on the home screen. **Calculated** with the assumptions
above, not measured on a hosted server; the smallest limit counts:

| | The app without the mailbox | With it on iPhones | With it on Android |
|---|---:|---:|---:|
| Database of 500 MB | 9,700 / 2,100 / 270 | the same | 3,100 / 1,250 / 250 |
| Traffic of 5 GB, without a backup of our own | 143,000 / 20,000 / 5,600 | 11,000 / 5,900 / 3,100 | 8,400 / 4,800 / 2,700 |
| Traffic of 5 GB, with our own daily backup | 3,600 / 750 / 100 | 2,800 / 690 / 100 | 1,000 / 430 / 90 |

So with moderate use and the daily backup a public release needs, plan with **about 700 registered people on iPhones and about 400 on Android**. The figures for one kind of phone below look at the
mailbox alone. They are **never the number of people the app can have**.

**Android.** Each look is a sync of the app and renews the session ([WIDGET.md](WIDGET.md#the-look-on-android)). **Calculated** from the measured bytes, not measured with real phones:

| For each person with the mailbox on Android | |
|---|---:|
| Sign-in records, once they level off after 90 days | 277 KB |
| Traffic a month | 0.9–1.6 MB |

- The mailbox alone, without any other use of the app: the records fill the 500 MB at roughly 1,590 such people.
- Also for the mailbox alone, our own daily backup is the tighter limit: its traffic reaches the 5 GB at about 380 such people, if a backup is as large as the whole database, the empty project included.
- It only levels off if the daily clean-up runs. On a hosted server that has to be scheduled ([DEPLOYMENT.md](DEPLOYMENT.md), part 2).
- "Active in the last 30 days" in `usage.mjs` then also counts phones on which only the mailbox looked and nobody opened the app.

**iPhone.** The widget asks one small question ([WIDGET.md](WIDGET.md#the-look-on-the-iphone)). It renews no session, so it adds **no sign-in records**, and nothing on the server grows with the number of looks:

| For each iPhone with the mailbox | |
|---|---:|
| Looks a day, at most about | 6 |
| Stored: one row with the key for each session, with its indexes | 111 to 217 bytes |
| Traffic of one look, request and answer | 76 bytes sent and 17 to 27 received, without the headers (those of the answer: 305). With connection and encryption, estimated: 1 to 7 KB |
| Traffic a month, about 180 looks | 0.15 to 1.2 MB, estimated |
| Time of one look in the database | 2.8 ms with 10,000 letters, on the local server |

- Tries without a connection are repeated after an hour. They don't reach the server.
- The row goes with the session. Nothing has to be cleaned up.
- The looks alone would use up the 5 GB of traffic a month at about 4,000 iPhones, at the high figure. **That is not a number of users:** the app itself reaches its limits much earlier, see the table above.
- The look needs no paid Apple account. Giving the app to others does, with or without the mailbox (below).

## Required, recommended, optional
**Required** means that a law, a store, a technical limit or a release rule of our own names it. "Ours" is the list in [KNOWN_LIMITATIONS.md](KNOWN_LIMITATIONS.md#what-blocks-a-release).

| Item | A month | Class | Why, or the risk without it and what costs $0 instead |
|---|---:|---|---|
| Apple membership | 8.25 | **Required** for iPhone | Apple's rule for the App Store and TestFlight. Not needed for the simulator, nor for the mailbox to look by itself. Own iPhone with a free account: not proven for this app ([RELEASE.md](RELEASE.md#iphone)) |
| Google Play account | 25 once | **Required** for Google Play | Google's rule |
| Email sender | 0 | **Required**, hosted | Supabase's own reaches only the project's team. An ordinary mailbox does for few people; its daily limit decides how many |
| CAPTCHA (Turnstile) | 0 | **Required**, public | Ours; production builds refuse to start without its key |
| Public pages | 0 | **Required**, public | Both stores want the address of a privacy policy. Any free static host will do |
| Backup made daily, restored once | 0 | **Required**, hosted | Ours. It asks for a backup, not for the host's |
| Daily clean-up, report alert | 0 | **Required**, public | Ours; the privacy policy promises "once a day" |
| Moderator and second person, legal review | time, fees | **Required**, public | Ours |
| **Supabase Pro** | 25 | **Recommended** in public | See below. Required from the points listed there |
| Domain | 1 | **Recommended** | Without it codes come from a private mailbox and may land in spam more often. Resend sends to other people only with a domain, so with Resend it is required |
| Paid email | 20 | Optional | Required above 3,000 emails a month or 100 a day with Resend |
| Bigger server | from 5 | Optional | After a load test |
| Point-in-time recovery | about 100 | Optional | Without it a loss can cost up to a day of letters, also on Pro |
| Paid builds | 19 | Optional | Free: 15 Android and 15 iPhone builds a month, with a queue |
| GitHub beyond the $12 included | – | Optional | Wait for the next month |
| Error monitoring, paid staging project, custom API domain | – | Too early | The app has no monitoring, and adding it changes the privacy forms |

Not to be cut, whatever the plan: backups with a practised restore, CAPTCHA, the clean-up, the report alert, moderation time, legal review.

### The arguments for Supabase Pro
| Argument | Does it make Pro required? | Risk that stays on the free plan |
|---|---|---|
| The free plan makes no backups | No. Supabase itself [advises free projects to export their data](https://supabase.com/docs/guides/platform/backups). We need a backup, and it can be ours | It hangs on one computer and one person. If it stops unnoticed and the server is lost, **letters are gone for good**. Our scripts [cannot do it for a hosted project yet](RECOVERY.md#hosted-project) |
| It pauses after a week of little use | No. [A few requests a day](https://supabase.com/docs/guides/platform/free-project-pausing) are typically enough to prevent it, a warning comes a week before, and it can be resumed for a year | While paused nobody can sign in, send, fetch or delete an account, and the clean-up stands still |
| 500 MB | Only when reached | If the month's average is higher, Supabase [may refuse all requests](https://supabase.com/docs/guides/platform/database-size) until the plan is paid, or until the next month if the database has shrunk. Ours will not shrink |
| Support by email | No. We promise nobody an answer time | In a failure only the public forum helps |
| Logs for 7 days instead of 1 | No | An attack noticed late can no longer be traced |

Pro is no reason to stop our own copy: its backups are daily too, and they vanish with the project.

**What our texts promise:** the [privacy policy](../site/privacy.html) says that backups clear within 7 days and that we clean up once a day. The
[terms](../site/terms.html) say that letters may be lost and that the app may not always work. Neither promises backups, availability or support.

### When the paid plan becomes required
Any one of these is enough. Nothing upgrades by itself: **the owner says yes, or the app stays closed to new people until the point is settled.**
1. **Going public, or inviting anybody to a hosted server, without a daily backup of our own that was restored once.**
2. In public, the newest good backup is more than 2 days old, or a test restore fails, and it is not put right the same day.
3. The database is 90 % full (450 MB, all projects together) and still growing. At 80 % the recommendation is prepared.
4. Traffic, with our own backups, reaches 90 % of 5 GB in a month.
5. The project was paused once while the app was public.
6. A published text, a contract or the lawyer asks for something only a paid plan gives: backups by the host, longer logs, support.
7. 50,000 active people a month.

**For the owner to decide before going public:** pay $25, or accept in writing the risks in the table above and name who looks at the backup every day.
Recommended: pay. For tests and invited people the free plan stays, with a daily backup of our own.

**A possible jump:** `KNOWN_LIMITATIONS.md` asks for written security assurances from the vendors. Supabase's data agreement comes with the terms,
but its SOC 2 report only with the Team plan, $599 a month. Ask the lawyer early whether the agreement is enough.

## Prices

| Item | Price | Catch |
|---|---|---|
| [Supabase Free](https://supabase.com/pricing) | 0: 50,000 active people, 500 MB, 5 GB traffic | No backups, logs for 1 day, 2 projects. The 500 MB [hold for all projects of the organisation together](https://supabase.com/docs/guides/platform/database-size). [Pauses](https://supabase.com/docs/guides/platform/free-project-pausing) after a week of little use |
| Supabase Pro | 25, with 10 of server credit: 100,000 active people, 8 GB, 250 GB traffic, 7 daily backups, logs for 7 days | Then 0.00325 a person, 0.125/GB stored, 0.09/GB traffic |
| [Server size](https://supabase.com/docs/guides/platform/compute-and-disk) | Micro 10, Small 15, Medium 60, Large 110 | |
| [Point-in-time recovery](https://supabase.com/docs/guides/platform/backups) | About 100 for 7 days | Replaces the daily backups |
| [Resend](https://resend.com/pricing) | Free as above; 20 for 50,000 | Needs a domain |
| [Amazon SES](https://aws.amazon.com/ses/pricing/) | 0.10–0.16 per 1,000 | Depends on the account type; more to set up |
| [Turnstile](https://developers.cloudflare.com/turnstile/plans/) | 0 | |
| [Tailscale](https://tailscale.com/pricing) | 0 for up to 6 people | Not for business use |
| [Expo builds](https://expo.dev/pricing) | Free as above; Starter 19 | Free builds wait in a queue |
| [GitHub Actions](https://docs.github.com/en/billing/reference/actions-runner-pricing), private repository | [12 a month included](https://docs.github.com/en/billing/concepts/product-billing/github-actions); Linux 0.006, Mac 0.062 a minute. At most: an iPhone run 4.71, an Android run 0.72, a push of code 0.30 with the scan (usually about 0.08), a push of documents or a pull request 0.006 | Phone runs start only by hand while it is private. Beyond the 12 it stops without a bill if no payment method is stored, and costs money if one is. Then only a [budget](https://docs.github.com/en/billing/concepts/budgets-and-alerts) of $0 with "Stop usage when budget limit is reached" forbids it, and it counts only what is used after it was made; without that option it only sends an email |
| [Apple](https://developer.apple.com/programs/whats-included/), [Google Play](https://support.google.com/googleplay/android-developer/answer/6112435) | 99 a year, 25 once | New personal Google accounts need 12 testers for 14 days |
| Domain | About 10–15 a year | From price lists of third parties |

## Why the two earlier estimates differed so much

| At 10,000 people | First: 222–267 | Second: 35–60 | Now: 34–60 recommended |
|---|---|---|---|
| Error monitoring, paid builds | counted | left out | Left out: optional, and the app has none |
| Supabase Pro | counted | required for everything public | Recommended in public, required at measured points |
| Point-in-time recovery, about 100 | counted | optional | Optional |
| Server | large, not measured | small | Small, until a load test shows otherwise |
| Consent checks for age 12 | counted | left out | Left out: age 12 is closed |
| A letter | not measured | 2 KB | 1.0 / 1.3 / 2.5 KB by length, with answers and indexes |
| Sign-in records of a daily user | not named | 40 KB, estimated | 0.9 KB for each hour of use, removed after 30 days (log) and 90 days (used tokens) |

So the difference was mostly **optional services counted as required**, not another price or load. At 100,000 people (454–904 against 88–116) the reasons were
the same.

People stay the uncertain part: how many come back, how much they write, how many reports there are. After the first month of a real beta, replace the
assumptions with the figures of `usage.mjs`.
