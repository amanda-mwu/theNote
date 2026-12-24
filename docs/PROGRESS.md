# Progress

Checkpoint for resuming work. Update it with every milestone.

**State:** the app is built, reviewed and tested on a local server, a virtual Android phone and Apple's iPhone simulator. A pilot for two
people in one home is ready ([PILOT.md](PILOT.md)). It is not hosted and not published. The app code this describes is `5cef534`; later commits change documents only.
**Next action:** the owner's steps below. Results of every check are in [QA_RESULTS.md](QA_RESULTS.md).

| Phase | State |
|---|---|
| Setup, architecture, contract | done |
| Database, security rules, server functions | done on the local server |
| Design system, artwork, screens, offline storage and sync | done |
| Security reviews, independent behaviour review, code cleanup, visual refinement | done three times, see [AGENT_REVIEWS.md](AGENT_REVIEWS.md) |
| Android test build and phone journeys | done on a virtual phone; repeated by GitHub on Android 14, see [QA_RESULTS.md](QA_RESULTS.md) |
| iPhone: compiles unsigned, journeys with a server in the simulator, nothing readable left in its files | done in the simulator, see [QA_RESULTS.md](QA_RESULTS.md) |
| iPhone: a real phone, TestFlight | waits for an Apple account |
| Backup and restore | encrypted, daily if switched on, seven days, a second place if chosen ([RECOVERY.md](RECOVERY.md)); practised with made-up data; hosted: not yet |
| Lost mailbox | recovery code, works from 7 days after it was made |
| Costs and capacity | measured and modelled ([OPERATING_COSTS.md](OPERATING_COSTS.md)); $0 a month for the pilot |
| Pilot at home: encrypted connection, accounts by invitation only, test app, guide | ready; needs two Android phones |
| Hosted server, email sender, CAPTCHA key | waits for the owner's accounts |
| Store release | waits for all of the above and the legal texts |

**Pilot, first steps of the owner:** start it ([PILOT.md](PILOT.md)), keep a copy of the backup key somewhere else, choose a second place for backups,
and switch the daily backup on if wanted.

## Steps only the owner can take
What each open point blocks is listed in [KNOWN_LIMITATIONS.md](KNOWN_LIMITATIONS.md).

| Step | Where | Unlocks |
|---|---|---|
| Create the hosted project (Supabase Free to begin with; paying needs the owner's yes) | [DEPLOYMENT.md](DEPLOYMENT.md), part 2 | Everything outside this computer |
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
- Putting the finished web page for invitation links (`site/invite.html`) online, together with the first hosted server.
- The rare circle of locks on a birthday, see [SECURITY.md](SECURITY.md), once the pilot has shown how people use the app.
