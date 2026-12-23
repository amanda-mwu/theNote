# Moderation

Checked 2026-12-23. A process to run, not legal advice.

## What we look at
Only what people report. There is no routine reading of letters. A word filter stops some letters before sending
(`content_blocked`); it will miss things and must not be described as scanning for abuse. The law does not require us to
monitor, but it does require action once we know ([18 USC 2258A](https://www.law.cornell.edu/uscode/text/18/2258A)).

## Handling a report
1. `mod_list_reports(...)` for open reports, most serious first.
2. `mod_view_report(id, moderator)`. The view is logged. Read only the snapshot. `left_but_known: true` means the person has left,
   but `suspend` still works: it keeps their address out.
3. Decide using the guidelines. Consider age groups, repeats and context.
4. `mod_act(...)` with `dismiss`, `warn`, `remove_letter`, `suspend` or `escalate`, and a short factual note that does not
   quote the letter.
5. Never tell the reported person who reported them.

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
| Escalate | Anything at level 1, or where the moderator is unsure |

## Child sexual exploitation
Once we have actual knowledge of an apparent violation, a CyberTipline report is due **as soon as reasonably possible**. The
duty includes enticement and child sex trafficking, not only images, so it can arise in a text-only app. Knowingly failing to
report can bring a fine of up to $600,000 for a first violation by a service our size (same law). The lawyer should confirm
that we count as a "provider"; plan as if we do.

1. Suspend the account. Do not contact or warn the person.
2. Do not copy, forward, screenshot or email the material.
3. If someone is in immediate danger, call 911 first. Then report to NCMEC's CyberTipline
   ([missingkids.org](https://www.missingkids.org/gethelpnow/cybertipline), 1-800-843-5678).
4. Keep the reported content for **one year** in restricted storage. **Pause normal deletion for it.**
5. Record the report number and time. Tell the lawyer.

Register with NCMEC as a provider before launch. An archived NCMEC page gives espteam@ncmec.org; confirm the address first.

## Other escalations
- **Self-harm:** point the reporter to 911 and 988. We cannot promise emergency help and never say we can.
- **Threat to life:** police. Disclose only what is needed, after a second person agrees where time allows.
- **Legal requests:** in writing, to the owner; the lawyer reviews.
- **Intimate images:** the app carries no images, but the Take It Down Act covers most services built on user content
  ([47 USC 223a](https://www.law.cornell.edu/uscode/text/47/223a)). Accept requests from anyone, including people without an
  account, give a reference number and act within **48 hours**.

## Appeals
A suspended person can use `submit_appeal`. Aim to answer in 7 days. Someone other than the first moderator decides when there
is more than one; otherwise the owner re-reads it after a day. `uphold` keeps the restriction in place and
`overturn` lifts it, for suspensions and age locks alike.

## Must be in place before launch
- [ ] A named moderator, a backup, and a daily check including weekends
- [ ] A named child safety contact with a monitored address
- [ ] An alert when a level 1 report arrives. **Gap:** nothing in the contract notifies a person
- [ ] A way to run the moderation functions without handing out the service key
- [ ] A legal hold, so `purge_expired()` and account deletion skip preserved material. **Gap**
- [ ] NCMEC registration and one written rehearsal
- [ ] Lawyer's contact, and the local police non-emergency route
- [ ] Support for the moderator: this work can be distressing

One person can cover this at small scale. Past roughly 10,000 people, plan paid cover (`OPERATING_COSTS.md`).
