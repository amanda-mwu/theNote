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
| Any real phone at all: feel of the animations, vibration, TalkBack and VoiceOver by ear, battery, the mailbox on the home screen | Every release |
| **The iPhone mailbox's key gets a limited life and is renewed safely.** Today it lives as long as its session, which has no fixed end ([SECURITY.md](SECURITY.md), accepted for the private pilot only) | Every public release |
| **Signing out without a connection reliably ends the key on the server.** Today a copy made earlier works until that session is ended there (accepted for the private pilot only) | Every public release |
| **The mailbox on the home screen tried on a real Android phone and a real iPhone**: adding, tapping, signing out, restart, locked phone, Low Power and Low Data Mode | Every public release |
| **Its real timing and battery use**: the full 4 hours over several days on both, with the app closed, and the battery compared with and without it. So far: forced looks on Android, 5 instead of 240 minutes on the iPhone | Every public release |
| A daily backup of the hosted server, by our own script (not built yet) or the paid plan, restored once. The promise that backups clear within 7 days depends on it | Every release |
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
- **The app switcher** is meant to show blank paper instead of a letter. On virtual phones the kept picture was blank wherever it was seen; no real phone was tried. What each version did is in [QA_RESULTS.md](QA_RESULTS.md#app-switcher-on-android). What remains:
  - Android 10, and by assumption 9 with gestures: the page is readable while the finger of the swipe is still down. The picture kept afterwards is blank.
  - Android 7, 9 and 10: screenshots are forbidden, so screen recording, sharing and casting are black too.
  - Android 11 to 13: the page stays blank while the notifications, the small picture after a screenshot, or another app's floating window with the keyboard focus is open. An unusual
    popup of our own could do the same; none is known.
  - Android 13 to 16: suggestions of the keyboard can stay visible.
  - Split screen: going straight to the switcher shows the page.
  - TalkBack can still press what lies under the paper.
  - Android 7.1, 8.1, 12 and 12L were not run; they are assumed to behave like their neighbours. No real phone was tried.
  - iPhone: in the simulator (iOS 26.4) the picture iOS keeps is blank for one page: Write with the keyboard open, dark theme, the typed words scrolled out of view, on leaving for another app. Not seen: words being hidden,
    a received letter, the light theme, the view while the finger is down, an iPad, a real iPhone.
    Whether the keyboard's suggestions stay visible was not tested.
    An independent review of the check found no leak and calls the evidence partial: one of four new pictures was judged, and no run without the cover shows that the check would notice words.
    On an iPad with several windows of the app a second one might stay uncovered (inferred, not tried).
  - On Android 8, on 11 and newer, and on the iPhone, screenshots, recording and screen sharing show letters while the app is open.
- **Copying a code on Android 13 and 14** shows Android's own preview for some seconds: a recovery code as dots, an invitation code in plain text.
- **Android's sampled memory checks are off on every phone**, because they could end the app at its start ([DECISIONS.md](DECISIONS.md), 46). Lost are hints about memory errors in native code.
- **A finger held on a closing dialog for more than 700 ms** can still cost the next tap.
- **Changing the email address needs both mailboxes**, or a recovery code made at least 7 days before. **Whoever has neither can't get back in:**
  support gives no account back by hand.
- **An app that is too old** still shows its letters, but sends and fetches nothing until it is updated.
- **A phone whose clock runs an hour or more fast** renews its sign-in at every call. In one rare case that can end the next person's sign-in: somebody
  signs out while a renewal is under way, another person signs in within seconds, and the server then refuses the renewal.
- **Unsent drafts are lost** when the account is signed out from another device, because the phone's copy is erased.
- **The word filter for names knows English only.**
- **The terms are enforced by the app, not by the server.** Somebody who calls the server directly could use an account without agreeing to new terms.
- **No push notifications.** New letters appear when the app is opened. The only notification is the optional daily reminder.
- **The mailbox on the home screen can be late** ([WIDGET.md](WIDGET.md#when-the-picture-changes)):
  - Android: with the app closed it looks about every 4 hours, and Android may put that off without a latest time. Never for children, and not after "Force stop" until the app is opened.
  - iPhone: with the app closed the widget asks at the earliest every 4 hours. iOS decides when, and may put it off without a latest time. Not for children, not in Low Power or Low Data Mode, and not while something opened or put away on this phone waits to be sent.
  - Installing the app on one's own iPhone with a free Apple account is not proven; giving it to others needs the paid program ([RELEASE.md](RELEASE.md#iphone)).
  - While the server can't be reached the last picture stays, in the pilot whenever the phone is away from home or the computer is off.
  - A changed text size of the phone may show only when the app is next used.
  - Tried on virtual phones only: Android 16, briefly Android 7, and a simulated iPhone with iOS 26.4. No real phone, battery not measured, the full 4 hours never waited for: [QA_RESULTS.md](QA_RESULTS.md#the-iphones-mailbox-looks-by-itself-2026-12-30).
- **The mailbox on the home screen is seen by whoever sees the home screen**: that something is unopened, of which kind, and whether more than one. Its small record is not encrypted.
- **English only.**
- **The browser preview is not a product**: its storage is not encrypted.
