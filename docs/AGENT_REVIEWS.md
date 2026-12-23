# Reviews

**No outside professional has reviewed or penetration-tested this app, and no lawyer has read its texts.** These were internal reviews, done
by someone other than the author of the code. All on 2026-12-23, against the local server and a virtual Android phone.

| Review | Looked at | Found | Outcome |
|---|---|---|---|
| Policy and product | Store rules, children's privacy law, costs | Email consent is not enough for age 12; store age signals are compulsory in some states | Age 12 built but closed in production; age signals can only lower an age |
| Security, first pass | Accounts, database, webhook, app storage | 11 findings, 1 critical: a password set in advance could take over an account | Fixed |
| Security, second pass | The fixes, attacked again | Takeover closed; 7 new findings, mostly guardians and suspension | Fixed |
| Security, third pass | The fixes again | A parent could be imitated; leaving lifted the age lock; CAPTCHA would have broken sign-in | Pairing code, 12-month lock, CAPTCHA support |
| Security, fourth pass | The third round in the database | Nothing above low; 4 low items written down | Accepted, see [SECURITY.md](SECURITY.md) |
| Behaviour and tests | Sending, sync, two devices, the promise that senders learn nothing; 28 deliberate breaks | High: a block could be detected through one's own requests. Medium: unreachable answers, order of letters, sending after reconnecting. 14 breaks unnoticed by tests | Fixed; 4 new test files, 13 of the 14 breaks noticed since |
| Visual refinement | The app on the phone in light, dark and 200% text | Cut letters at large text, crowded Home, stamp count that read like a score | Fixed |
| Code cleanup | Duplicates and dead code across the app | 175 lines fewer, same behaviour. Left for later: a shared folder for settings parts, one `Enrollment` type, one sort rule for people | Done |
| Final audit | Whether documents and claims match the app | Pass with notes, nothing critical. High: privacy page left out kept data; no usable step to hold evidence; release blockers contradicted each other | Fixed, `hold` command added |
| Moderation change | One action to suspend and remove; alerts for threats and self-harm | No blocker. Two older medium gaps: a letter under way during a suspension arrived; a request survived a change to teen. Four ways for account deletion to clash with other calls | Fixed. Each new race test failed on the old server. The last small round was checked by those tests, not by another reviewer |
