# Progress

Checkpoint for resuming work. Update it with every milestone.

**Phase since 2026-12-25: private pilot.** The owner accepted the engineering milestone and closed the development cycle. The checkpoint is commit `b18c438`, tag
`pilot-checkpoint-2026-12-25`. No new features, architecture changes or refactoring. Work starts again only from tests on real phones, confirmed defects and what
the two people of the pilot say. The limits in [KNOWN_LIMITATIONS.md](KNOWN_LIMITATIONS.md), the open requirements for a public release and the $0 a month all stay.

**State, 2026-12-24:** the app is built. The final app code is commit `926f14c`; it passed the automated tests, the checks at GitHub, the ten Android journeys and the nine iPhone journeys on virtual phones. It is not hosted and not published, and no real phone
has used it. The owner's last corrections are in the code: notes and questions apart, an Archive that opens on what was put away, stamps that come by themselves instead of being
collected, a cover for the app switcher, phone runs at GitHub that start only on purpose while the repository is private.
**2026-12-25:** the owner's first changes from the pilot are built on top of it, see "From the pilot" below and [QA_RESULTS.md](QA_RESULTS.md).
**2026-12-26:** a mailbox for the home screen, Android and iPhone, was built. **Merged on 2026-12-30** for the private pilot, by the owner's decision (DECISIONS 53). How it works: [WIDGET.md](WIDGET.md).
Tried on virtual phones with Android 16 and, briefly, 7, and on a simulated iPhone with iOS 26.4 ([QA_RESULTS.md](QA_RESULTS.md#the-mailbox-on-the-home-screen-2026-12-26)). Open: a real phone.
**2026-12-30:** the iPhone's mailbox looks by itself while the app is closed, about every 4 hours like Android, without push and for $0 (DECISIONS 52). The earlier statement that this needs push and a paid Apple account was wrong.
State: built, reviewed, and seen on a simulated iPhone with a shortened interval. Results: [QA_RESULTS.md](QA_RESULTS.md#the-iphones-mailbox-looks-by-itself-2026-12-30).
Open afterwards: real phones, the Android versions between, the battery over days.
**Nothing of the version of 2026-12-24 waits for a test at GitHub.** Not run: real phones, Android 12, and what [KNOWN_LIMITATIONS.md](KNOWN_LIMITATIONS.md) names.
**Next action:** the owner brings the pilot up to date: `START-THE-NOTE.ps1`, then the app that is already built, over the old one ([PILOT.md](PILOT.md)). The upgrade was tried ([QA_RESULTS.md](QA_RESULTS.md#the-pilots-new-app-over-the-old-one-2026-12-30)). The owner also turns the repository private ([RELEASE.md](RELEASE.md#before-the-repository-turns-private-again)) and starts the pilot on real phones ([PILOT.md](PILOT.md)). Results of every check, and on which version, are in [QA_RESULTS.md](QA_RESULTS.md).

**Plainly:** letters are not end-to-end encrypted, and the app is not meant for sensitive correspondence. In the pilot the computer controls the mailboxes of both people, so whoever
runs it can sign in as either.

| Phase | State |
|---|---|
| Setup, architecture, contract | done |
| Database, security rules, server functions | done on the local server |
| Design system, artwork, screens, offline storage and sync | done |
| Security reviews, independent behaviour review, code cleanup, visual refinement | see [AGENT_REVIEWS.md](AGENT_REVIEWS.md); the last corrections were checked independently, no defect in the product |
| Android test build and phone journeys | done on virtual phones: all ten on Android 14 with the final code; on Android 16 one with the final code, nine with an earlier build |
| App switcher hides letters | seen on nine virtual Android versions, with gaps on Android 10 and in split screen ([KNOWN_LIMITATIONS.md](KNOWN_LIMITATIONS.md)); on the iPhone only partly: one page, dark theme, one simulator, by the picture iOS keeps |
| iPhone: compiles unsigned, journeys with a server in the simulator, nothing readable left in its files | done in the simulator with the final app code |
| iPhone: a real phone, TestFlight | TestFlight waits for the paid Apple account. One's own iPhone with a free account: possible for the mailbox, not proven for the whole app ([RELEASE.md](RELEASE.md#iphone)) |
| Backup and restore | encrypted, daily if switched on, seven days, a second place if chosen ([RECOVERY.md](RECOVERY.md)); practised with made-up data; hosted: not yet |
| Lost mailbox | recovery code, works from 7 days after it was made. Without one there is no way back: support gives no account back by hand |
| Costs and capacity | measured and modelled, required and recommended apart ([OPERATING_COSTS.md](OPERATING_COSTS.md)); $0 a month for the pilot |
| Daily backup of a hosted server by our own script | not built. Until it is, going public needs the paid database plan |
| Pilot at home: encrypted connection, accounts by invitation only, test app, guide | ready; needs two Android phones |
| Turning the repository private again | the owner, after the final runs: [RELEASE.md](RELEASE.md#before-the-repository-turns-private-again) |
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

## From the pilot, for the next version
Built on 2026-12-25 unless it says otherwise. The app on the phone needs a new build for it; accounts and letters stay.

| What the owner met, 2026-12-25 | Change | State |
|---|---|---|
| "Read it once more", before sending, was not understood | Called "Preview" now, for notes and questions | built |
| An accepted request did not show on the open People page until it was dragged down | None: dragging down to refresh is fine | decided by the owner, stays as it is |
| "Color" in the private details of a person does not say what it is for | A "?" next to the title "Color". A tap shows what it is for (a ring around their picture, seen only by you), another tap hides it. Hidden at first; at least 48 to touch, and read out by TalkBack and VoiceOver as open or closed | built |
| A new answer stood on Questions twice: as an envelope on top and with its question below | Every exchange once. New answers are sealed envelopes with the question on them, first under "Answered" (DECISIONS 47) | built |
| Nothing said where something unopened is | Small dots on Notes, Questions, "For you" and "Answered", without a number (DECISIONS 48) | built |

## Ideas for later, none of them needed for the pilot
- **To evaluate: Android's mailbox could look the way the iPhone's does**, with the small question instead of a whole sync. Today each look renews the session, which leaves about 277 KB of sign-in records for each person and is what limits
  the free plan first ([OPERATING_COSTS.md](OPERATING_COSTS.md#the-mailbox-on-the-home-screen)). Condition: letters written without a connection must still go out from the background as they do now, so a look may only be small
  when nothing waits to be sent. To weigh: a second kind of key on Android, letters that are no longer on the phone before the app is opened, and what counts as using the account. Not started, not decided.
- After opening, keep the envelope with its stamp small below the letter, as a keepsake.
- A picture of its own for "Not quite yet" (under 12).
- Putting the finished web page for invitation links (`site/invite.html`) online, together with the first hosted server.
- The rare circle of locks on a birthday, see [SECURITY.md](SECURITY.md), once the pilot has shown how people use the app.
