# Known limitations

## What blocks a release
This is the only list. Other documents point here.

| Open | Blocks |
|---|---|
| Hosted server, email sender and CAPTCHA key. Everything was tested on the local stack only | Every release |
| The daily clean-up scheduled and checked. Until then no old data is removed ([DEPLOYMENT.md](DEPLOYMENT.md)) | Every release |
| Legal texts: names, address, contacts and governing law are missing, and no lawyer has read them | Every release |
| A moderator, a second person, a child safety contact, and the report alert seen working ([MODERATION.md](MODERATION.md)) | Every release |
| Registration with NCMEC, and one rehearsal | Every release |
| Data agreements and written security assurances of Supabase, Cloudflare and the email sender | Every release |
| A written security program with a named coordinator | Every release |
| Store age signals tested with real App Store and Google Play accounts. Built, but only tried with made-up signals | **Any US production release**: Texas now, California from 2027-01-01 |
| A lawyer's view on teens in Tennessee, Nebraska and Virginia ([CHILD_SAFETY.md](CHILD_SAFETY.md)) | US release to people under 18 |
| A signed iPhone build on a real iPhone. So far the app ran only in Apple's simulator, there with a server ([QA_RESULTS.md](QA_RESULTS.md)) | iPhone release |
| Any real phone at all: feel of the animations, vibration, TalkBack and VoiceOver by ear, battery | Every release |
| A daily backup of the hosted server, by our own script (not built yet) or the paid plan, restored once | Every release |
| A parental consent provider, and a lawyer's approval of the notice to parents. The server refuses test consent in production | Age 12 only, which stays closed until then |

## Accepted for the first version
- **No outside professional has reviewed or attacked the app.** The security reviews were internal ([AGENT_REVIEWS.md](AGENT_REVIEWS.md)).
- **Not end-to-end encrypted, and not for sensitive correspondence.** Whoever runs the server could read letters. The app says so.
- **In the pilot at home, whoever runs the computer can sign in as either person**: it controls the mailbox of both ([PILOT.md](PILOT.md)).
- **An address can be tested for an account** through the sign-in service's own endpoints. CAPTCHA and rate limits slow it down.
- **A suspended person can come back** with another email address.
- **Moderation can hint at a report.** When a moderator removes a letter it also leaves the sender's mailbox, and a warning is shown to the person warned.
- **Someone whom the store's age signal lowers can come back as an adult** with another mailbox, or with an address the account gave up before the signal.
  The signal lowers them again if the phone still shares it.
- **A child who leaves stays locked for 12 months**, also when they turn 13 in that time. Support can lift it.
- **Whoever owns a mailbox that a child or a lowered account used before** may be refused for up to 12 months. Support can lift it.
- **A guardian can start the 30-day waiting period again** by removing a child's enrolment and giving consent once more.
- **A child may stay locked for up to a year after turning 13** if the phone's store keeps reporting the old age range. An appeal lifts it.
- **The app switcher:** TODO-FINAL (which versions of Android, and the iPhone, still show an open letter, and when).
- **Changing the email address needs both mailboxes**, or a recovery code made at least 7 days before. **Whoever has neither can't get back in:**
  support gives no account back by hand.
- **An app that is too old** still shows its letters, but sends and fetches nothing until it is updated.
- **A phone whose clock runs an hour or more fast** renews its sign-in at every call. In one rare case that can end the next person's sign-in: somebody
  signs out while a renewal is under way, another person signs in within seconds, and the server then refuses the renewal.
- **Unsent drafts are lost** when the account is signed out from another device, because the phone's copy is erased.
- **The word filter for names knows English only.**
- **The terms are enforced by the app, not by the server.** Somebody who calls the server directly could use an account without agreeing to new terms.
- **No push notifications.** New letters appear when the app is opened. The only notification is the optional daily reminder.
- **English only.**
- **The browser preview is not a product**: its storage is not encrypted.
