# Known limitations

## Must be done before real people use it
| What | Why it is open |
|---|---|
| Nothing runs on a hosted server yet | Needs the owner's Supabase account. Everything was tested on the local stack only |
| No iPhone build has been made or tested | Needs an Apple account and a Mac or Expo's cloud build |
| Age 12 stays closed in production | Needs a parental consent provider and legal review. The server refuses test consent in production |
| Legal texts are drafts | Names, address, contact and governing law are missing, and no lawyer has read them |
| No moderator is appointed | Reports need a person, and a second one for appeals |
| Old data is removed only when the scheduled job runs | It is scheduled during deployment, see [DEPLOYMENT.md](DEPLOYMENT.md) |

## Accepted for the first version
- **Not end-to-end encrypted.** Whoever runs the server could read letters. The app says so.
- **An address can be tested for an account** through the sign-in service's own endpoints. CAPTCHA and rate limits slow it down.
- **A suspended person can come back** with another email address.
- **Moderation can hint at a report.** When a moderator removes a letter it also leaves the sender's mailbox, and a warning is shown to the person warned.
- **An adult account that the store's age signal lowered to teen can leave and join again as an adult.** The signal lowers it again if the phone still shares it.
- **A child who leaves stays locked for 12 months**, also when they turn 13 in that time. Support can lift it.
- **A guardian can start the 30-day waiting period again** by removing a child's enrolment and giving consent once more.
- **A suspended guardian can't release a child account.** Support has to step in, or it is deleted after 30 days.
- **A child may stay locked for up to a year after turning 13** if the phone's store keeps reporting the old age range. An appeal lifts it.
- **Unsent drafts are lost** when the account is signed out from another device, because the phone's copy is erased.
- **The word filter for names knows English only.**
- **No push notifications.** New letters appear when the app is opened. The only notification is the optional daily reminder.
- **English only.**
- **The browser preview is not a product**: its storage is not encrypted.
