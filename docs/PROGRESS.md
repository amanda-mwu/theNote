# Progress

Checkpoint for resuming work. Update it with every milestone.

**State:** the app is built, reviewed and tested on a local server and a virtual Android phone. It is not hosted and not published.
**Next action:** the owner's steps below. Results of every check are in [QA_RESULTS.md](QA_RESULTS.md).

| Phase | State |
|---|---|
| Setup, architecture, contract | done |
| Database, security rules, server functions | done on the local server |
| Design system, artwork, screens, offline storage and sync | done |
| Security reviews, independent behaviour review, code cleanup, visual refinement | done, see [AGENT_REVIEWS.md](AGENT_REVIEWS.md) |
| Android test build and phone journeys | done on a virtual phone |
| iPhone build | waits for an Apple account |
| Hosted server, email sender, CAPTCHA key | waits for the owner's accounts |
| Store release | waits for all of the above and the legal texts |

## Steps only the owner can take
What each open point blocks is listed in [KNOWN_LIMITATIONS.md](KNOWN_LIMITATIONS.md).

| Step | Where | Unlocks |
|---|---|---|
| Create the hosted project (Pro plan before real users) | [DEPLOYMENT.md](DEPLOYMENT.md), part 2 | Everything outside this computer |
| Choose an email sender and a domain | [DEPLOYMENT.md](DEPLOYMENT.md) | Sign-in codes for real people |
| Create a Cloudflare Turnstile key | [DEPLOYMENT.md](DEPLOYMENT.md) | Production builds; they refuse to start without it |
| Choose the final app identifiers | [RELEASE.md](RELEASE.md) | Store builds; they can't be changed later |
| Create an Expo account; join the Apple and Google developer programs | [RELEASE.md](RELEASE.md) | Store builds, iPhone build, store testing |
| Provide real store test accounts for the age signals | [CHILD_SAFETY.md](CHILD_SAFETY.md) | Any US production release |
| Fill in the legal name, address and contacts, and have the texts read by a lawyer. Ask about teens in Tennessee, Nebraska and Virginia | `site/README.md`, [CHILD_SAFETY.md](CHILD_SAFETY.md) | Public pages, store forms, release to teens |
| Accept the data agreements of Supabase, Cloudflare and the email sender; write the security program and name its coordinator | [PRIVACY.md](PRIVACY.md) | Release |
| Appoint a moderator, a second person and a child safety contact; register with NCMEC | [MODERATION.md](MODERATION.md) | Reports are handled |
| Decide whether and when to open age 12 | [CHILD_SAFETY.md](CHILD_SAFETY.md) | Needs a consent provider and legal review. Recommended: start at 13 |
