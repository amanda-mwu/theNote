# Operating costs

US dollars per month. Prices checked **2026-12-23**. No usage data exists yet, so every volume is an assumption.

## Confirmed prices

| Item | Price | Source |
|---|---|---|
| Supabase Pro | $25, with $10 compute credit; 100,000 active users, 8 GB disk, 250 GB egress, 2M function calls | [pricing](https://supabase.com/pricing) |
| Compute | Micro $10, Small $15, Medium $60, Large $110 | same |
| Overage | $0.00325 per user, $0.125/GB disk, $0.09/GB egress | same |
| Point-in-time recovery | $100 per 7 days kept | same |
| Resend | Free: 3,000 a month, 100 a day. Pro: $20 for 50,000 | [pricing](https://resend.com/pricing) |
| Amazon SES (alternative) | $0.10 per 1,000 | [pricing](https://aws.amazon.com/ses/pricing/) |
| Expo EAS | Free: 15 Android and 15 iOS builds. Starter $19 with $45 credit | [pricing](https://expo.dev/pricing) |
| Sentry | Free: 5,000 errors. Team $29 for 50,000 | [pricing](https://sentry.io/pricing/) |
| Apple Developer Program | $99 a year | [Apple](https://developer.apple.com/programs/whats-included/) |
| Google Play | $25 once | [Google](https://support.google.com/googleplay/android-developer/answer/6112435) |
| Stripe | Card 2.9% + $0.30; Identity $1.50 per check | [pricing](https://stripe.com/pricing) |

**Not public:** PRIVO, k-ID and SuperAwesome. Ask for quotes, including minimums. Stripe is a price reference only; we have not
established that its Identity product is an accepted parental consent method.

## Assumptions

| | Value |
|---|---|
| Monthly active | 60% of users |
| New users a month | 10% of users |
| Emails | 1.3 codes per new user, 0.5 per active user |
| Letters | 8 per active user, 4 KB each with indexes and both mailbox rows |
| Data sent | 0.5 MB per active user |
| Age 12, once live | 3% of new users, one check each at $0.50–$2.00 (**guess**, no quote) |
| Reports | 0.5% of active users, 15 minutes each, plus 5 hours a month of daily checks |
| Paid moderator | $30 an hour |
| Domain | $1 a month; static site hosting free |

## Volumes per month

| Users | Active | Emails | Letters | Database after 12 months | Egress | Checks | Reports |
|---|---|---|---|---|---|---|---|
| 100 | 60 | 43 | 480 | 0.02 GB | 0.03 GB | 0.3 | 0.3 |
| 1,000 | 600 | 430 | 4,800 | 0.23 GB | 0.3 GB | 3 | 3 |
| 10,000 | 6,000 | 4,300 | 48,000 | 2.3 GB | 3 GB | 30 | 30 |
| 100,000 | 60,000 | 43,000 | 480,000 | 23 GB | 30 GB | 300 | 300 |

At 100,000 users:
- Emails: 10,000 new × 1.3 + 60,000 × 0.5 = 43,000
- Database: 480,000 letters × 12 × 4 KB = 23 GB; extra disk (23.04 − 8) × $0.125 = $1.88
- Egress: 60,000 × 0.5 MB = 30 GB, inside 250 GB
- Moderation: 5 h + 300 × 0.25 h = 80 h × $30 = $2,400

## Monthly cost

| | 100 | 1,000 | 10,000 | 100,000 |
|---|---|---|---|---|
| Supabase Pro (auth included) | 25 | 25 | 25 | 25 |
| Larger compute, after credit | 0 | 0 | 5 (Small) | 100 (Large) |
| Point-in-time recovery | 0 | 0 | 100 | 100 |
| Extra disk | 0 | 0 | 0 | 1.88 |
| Bandwidth and functions | 0 | 0 | 0 | 0 |
| Email | 0 | 20 | 20 | 20 |
| Error monitoring | 0 | 0 | 29 | 29 |
| Builds | 0 | 0 | 19 | 19 |
| **Vendor subtotal** | **25** | **45** | **198** | **294.88** |
| Apple ($99 ÷ 12) and domain | 9.25 | 9.25 | 9.25 | 9.25 |
| Consent checks (estimate) | 0.15–0.60 | 1.50–6 | 15–60 | 150–600 |
| **Total without people** | **34–35** | **56–60** | **222–267** | **454–904** |
| Moderation hours | 5 | 5.75 | 12.5 | 80 |
| Moderation if paid | 152 | 173 | 375 | 2,400 |

One time: $25 for Google Play. Legal review and provider minimums are not priced here; get quotes.

## What this says
- **People and consent checks, not servers, decide the cost at scale.** If paid, moderation is the largest line at every size.
- Pay for Supabase Pro from the first real user; the free plan has no backups.
- Supabase's own email sender is for testing only: team addresses, 2 an hour. A custom sender starts at 30 an hour, so raise
  that limit before launch ([docs](https://supabase.com/docs/guides/auth/auth-smtp)).
- Resend's free 100 a day could block sign-ins on a busy day; the $20 plan removes that limit.
- Compute sizes are estimates. Load test before choosing.
- Crash monitoring is not in the app today. Adding it changes the privacy forms, and with age 12 live needs a Families check.
- Current cost, before launch: **$0** beyond developer accounts.
