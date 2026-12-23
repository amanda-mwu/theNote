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
| An iPhone build. None has been made or tested | iPhone release |
| A parental consent provider, and a lawyer's approval of the notice to parents. The server refuses test consent in production | Age 12 only, which stays closed until then |

## Accepted for the first version
- **No outside professional has reviewed or attacked the app.** The security reviews were internal ([AGENT_REVIEWS.md](AGENT_REVIEWS.md)).
- **Not end-to-end encrypted.** Whoever runs the server could read letters. The app says so.
- **An address can be tested for an account** through the sign-in service's own endpoints. CAPTCHA and rate limits slow it down.
- **A suspended person can come back** with another email address.
- **Moderation can hint at a report.** When a moderator removes a letter it also leaves the sender's mailbox, and a warning is shown to the person warned.
- **An adult account that the store's age signal lowered to teen can leave and join again as an adult.** The signal lowers it again if the phone still shares it.
- **A child who leaves stays locked for 12 months**, also when they turn 13 in that time. Support can lift it.
- **A guardian can start the 30-day waiting period again** by removing a child's enrolment and giving consent once more.
- **A child may stay locked for up to a year after turning 13** if the phone's store keeps reporting the old age range. An appeal lifts it.
- **Unsent drafts are lost** when the account is signed out from another device, because the phone's copy is erased.
- **The word filter for names knows English only.**
- **No push notifications.** New letters appear when the app is opened. The only notification is the optional daily reminder.
- **English only.**
- **The browser preview is not a product**: its storage is not encrypted.
