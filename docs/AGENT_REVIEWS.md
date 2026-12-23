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
| Pilot, security | Pilot server, build scripts, backups, everything changed since the last audit | Medium: the Android build copied pilot secrets and backups into its Docker volume. Lower: age of backups, shared signing key, notice for a changed email address | Fixed, the copies deleted. Three items accepted, see [SECURITY.md](SECURITY.md) |
| Pilot, behaviour, first pass | The same, plus repair, backup and "too old" | Not ready. Critical: an interrupted repair of a damaged local database lost unsent letters. High: backup clean-up could delete the newest backup. The pilot kept running after a failed safety check | Fixed |
| Pilot, behaviour, second pass | The fixes attacked again, and the new opening and sealing of letters | Both data-loss defects gone: 1,495 combinations of interruptions, nothing lost. Five low findings; 6 of 24 deliberate breaks unnoticed by tests | Fixed, with tests that notice those breaks |
| Design, second look | The running app in light and dark | A product with its own character; the opening of a letter was the weak point | Opening and sealing rebuilt |
| Requirements, second audit | Every requirement that was not verified, again | 214 of 294 verified, none missing; the hosting guide would have replaced the mail for a changed address | Guide fixed, 50 more screen tests, longer phone journeys. One of the new tests found that iPhones did not read errors aloud: fixed |
| Locks for earlier addresses, three passes | The last server change, attacked by calls at the same moment | First a stale lock; its repair brought two deadlocks, one of them with a child-safety report | Fixed; 60 pairs of calls in both orders are clean. Two very rare cases accepted, see [SECURITY.md](SECURITY.md) |
