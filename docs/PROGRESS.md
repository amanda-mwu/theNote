# Progress

Checkpoint for resuming work. Update it with every milestone.

**State:** the app is built, reviewed and tested on a local server and a virtual Android phone, and opens in Apple's iPhone simulator. A pilot for two
people in one home is ready ([PILOT.md](PILOT.md)). It is not hosted and not published. The code this describes is the latest commit on `main`.
**Next action:** the owner's steps below. Results of every check are in [QA_RESULTS.md](QA_RESULTS.md).

| Phase | State |
|---|---|
| Setup, architecture, contract | done |
| Database, security rules, server functions | done on the local server |
| Design system, artwork, screens, offline storage and sync | done |
| Security reviews, independent behaviour review, code cleanup, visual refinement | done twice, see [AGENT_REVIEWS.md](AGENT_REVIEWS.md) |
| Android test build and phone journeys | done on a virtual phone |
| iPhone: compiles unsigned, opens in the simulator, first pages tapped through | done on GitHub's Macs |
| iPhone: a real phone, TestFlight | waits for an Apple account |
| Backup and restore | practised with made-up data on this computer; hosted: not yet |
| Pilot at home: server, test app, guide | ready; needs two Android phones |
| Hosted server, email sender, CAPTCHA key | waits for the owner's accounts |
| Store release | waits for all of the above and the legal texts |

**Who has what:** no engineering task is under way or assigned. All open work is the owner's list below, then the ideas at the end.

## Steps only the owner can take
What each open point blocks is listed in [KNOWN_LIMITATIONS.md](KNOWN_LIMITATIONS.md).

| Step | Where | Unlocks |
|---|---|---|
| Create the hosted project (Pro plan before real users) | [DEPLOYMENT.md](DEPLOYMENT.md), part 2 | Everything outside this computer |
| Choose an email sender and a domain | [DEPLOYMENT.md](DEPLOYMENT.md) | Sign-in codes for real people |
| Create a Cloudflare Turnstile key | [DEPLOYMENT.md](DEPLOYMENT.md) | Production builds; they refuse to start without it |
| Choose the final app identifiers | [RELEASE.md](RELEASE.md) | Store builds; they can't be changed later |
| Create an Expo account; join the Apple and Google developer programs | [RELEASE.md](RELEASE.md) | Store builds, a build for real iPhones, store testing |
| Provide real store test accounts for the age signals | [CHILD_SAFETY.md](CHILD_SAFETY.md) | Any US production release |
| Fill in the legal name, address and contacts, and have the texts read by a lawyer. Ask about teens in Tennessee, Nebraska and Virginia | `site/README.md`, [CHILD_SAFETY.md](CHILD_SAFETY.md) | Public pages, store forms, release to teens |
| Accept the data agreements of Supabase, Cloudflare and the email sender; write the security program and name its coordinator | [PRIVACY.md](PRIVACY.md) | Release |
| Appoint a moderator, a second person and a child safety contact; register with NCMEC | [MODERATION.md](MODERATION.md) | Reports are handled |
| Decide whether and when to open age 12 | [CHILD_SAFETY.md](CHILD_SAFETY.md) | Needs a consent provider and legal review. Recommended: start at 13 |

## Ideas for later, none of them needed for the pilot
- After opening, keep the envelope with its stamp small below the letter, as a keepsake.
- A picture of its own for "Not quite yet" (under 12).
- The web page for invitation links, together with the first hosted server.
- The rare circle of locks on a birthday, see [SECURITY.md](SECURITY.md), once the pilot has shown how people use the app.
