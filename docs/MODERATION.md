# Moderation

Checked 2026-12-23. A process to run, not legal advice.

## What we look at
Only what people report. There is no routine reading of letters. A word filter stops some letters before sending
(`content_blocked`); it will miss things and must not be described as scanning for abuse. The law does not require us to
monitor, but it does require action once we know ([18 USC 2258A](https://www.law.cornell.edu/uscode/text/18/2258A)).

## Handling a report
Use the tool in this repository, on one trusted computer with Node, after `npm ci`. It needs three environment variables:
`SUPABASE_URL`, `MODERATOR_ID` (your name in the log; one for each person) and `SUPABASE_SERVICE_ROLE_KEY`. That key opens the whole
database: set it for the session only, never in a file in the project. Every command starts with `npm run moderation --`.

1. `list` shows open reports, child safety first, then threats and self-harm, then the oldest. `list escalated` shows those passed on. Check both every day.
2. `view <report id>`. The view is logged. Read only the snapshot. `left_but_known: true` means the person has left,
   but `suspend` still works: it keeps their address out.
3. Decide using the guidelines. Consider age groups, repeats and context.
4. `act <report id> <dismiss|warn|remove_letter|suspend|suspend_and_remove|escalate> "<note>"`, with a short factual note that does not quote the
   letter. **Everything except `escalate` closes the report.** A closed report takes no second action, and is deleted after 180 days
   unless it is on hold.
5. Never tell the reported person who reported them. A warning or a removed letter can still let them guess.

| Level | Reasons | First look | Decision |
|---|---|---|---|
| 1 | A child may be at risk, sexual content involving a minor, credible threat to life | 4 hours, every day | Same day |
| 2 | Self-harm, threats, adult sexual content sent to a minor | 12 hours | 24 hours |
| 3 | Bullying, harassment, unwanted sexual content | 24 hours | 3 days |
| 4 | Spam, something else | 3 days | 7 days |

These are internal targets. Publicly we say only that the most serious reports come first.

| Outcome | Used for |
|---|---|
| Dismiss | No rule broken |
| Warn | A first, minor breach |
| Remove letter | The letter itself breaks a rule |
| Suspend | Serious or repeated harm, or an adult contacting a minor sexually |
| Suspend and remove | Both at once: a report takes only one closing action |
| Escalate | Anything at level 1, or where the moderator is unsure |

## Child sexual exploitation
Once we have actual knowledge of an apparent violation, a CyberTipline report is due **as soon as reasonably possible**. The
duty includes enticement and child sex trafficking, not only images, so it can arise in a text-only app. Knowingly failing to
report can bring a fine of up to $600,000 for a first violation by a service our size (same law). The lawyer should confirm
that we count as a "provider"; plan as if we do.

If someone is in immediate danger, call 911 first.

1. **Hold the report before anything else:** `npm run moderation -- hold <report id>`. It keeps the report, the copy of the letter, the
   history, and the ids and email addresses of both people, also when they delete
   their accounts afterwards. (If the reported person left first, only a child-safety report still knows their address.)
2. Suspend, and take the letter out of both mailboxes: `npm run moderation -- act <report id> suspend_and_remove "<note>"`
   (`suspend` if no letter was reported). The held report keeps its copy.
   The writer can notice which letter is gone and guess who reported it. If that could put the reporter in danger, use `suspend` and ask
   the lawyer how to remove the letter. Do not contact or warn the person.
3. Do not copy, forward, screenshot or email the material.
4. Report to NCMEC's CyberTipline ([missingkids.org](https://www.missingkids.org/gethelpnow/cybertipline), 1-800-843-5678).
5. Record the report number and time. Tell the lawyer.
6. Keep the hold for at least **one year from the NCMEC report**. It has no end date. `lift-hold <report id>` ends it, and is refused
   in the first year after the hold began. Normal deletion then applies again.

Forgot the hold? It still works on a closed report, until the clean-up deletes that report.

Register with NCMEC as a provider before launch. An archived NCMEC page gives espteam@ncmec.org; confirm the address first.

## Other escalations
- **Self-harm:** point the reporter to 911 and 988. We cannot promise emergency help and never say we can.
- **Threat to life:** police. Disclose only what is needed, after a second person agrees where time allows.
- **Legal requests:** in writing, to the owner; the lawyer reviews.
- **Intimate images:** the app carries no images, but the Take It Down Act covers most services built on user content
  ([47 USC 223a](https://www.law.cornell.edu/uscode/text/47/223a)). Accept requests from anyone, including people without an
  account, give a reference number and act within **48 hours**.

## Appeals
A suspended person, or one locked by a store age signal, can appeal in the app. `appeals` lists them and
`decide <appeal id> <uphold|overturn>` answers. Aim for 7 days. Someone other than the first moderator decides when there
is more than one; otherwise the owner re-reads it after a day. `uphold` keeps the restriction in place and
`overturn` lifts it, for suspensions and age locks alike.

## An address that is refused because of the age rules
Someone may write that the app asks for a guardian, or refuses them, although they are old enough: a child, or an account the store called a
teen's, used that mailbox in the last 12 months. The app does not say this, and neither do we: only that we have looked into it. Let them write from that very address, so that
you know the mailbox is theirs. If you believe them, the owner runs this in the database (hosted: SQL editor):

```sql
delete from private.age_locked_addresses where email_hash = private.email_hash('<address>');
```
`DELETE 1` means the lock is gone and they can join now. `DELETE 0` means there was none: a guardian may have enrolled the address, which ends by itself after 30 days.

## Must be in place before launch
- [ ] A named moderator, a backup, and a daily check including weekends
- [ ] A named child safety contact with a monitored address
- [x] Legal hold: built and tested on the local server
- [ ] Alert for reports about a child at risk, a threat or self-harm: built. Deploy it and see a test alert arrive (`DEPLOYMENT.md`). Other
      reasons send no alert and wait for the daily check
- [ ] A trusted computer for the tool. It uses the service key, so only the owner and the named moderators may use it
- [ ] NCMEC registration and one written rehearsal
- [ ] Lawyer's contact, and the local police non-emergency route
- [ ] Support for the moderator: this work can be distressing

One person can cover this at small scale. Past roughly 10,000 people, plan paid cover (`OPERATING_COSTS.md`).
