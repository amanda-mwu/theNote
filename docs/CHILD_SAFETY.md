# Child safety

Rules checked **2026-12-23**. This is a working map, not legal advice and not a statement of compliance.
G1 to G9 are explained under "State of the code". What blocks a release is listed once, in
[KNOWN_LIMITATIONS.md](KNOWN_LIMITATIONS.md).

## Decision
**Launch for 13+. Keep age 12 switched off in production** until all of these exist: a live consent provider, a lawyer's
review, the published notices, and a staffed moderation queue. The server already fails closed (`consent_start` returns
`unavailable`, and only live consent counts), so this is a release setting, not a redesign.

## How the design maps to the rules

| Rule | What it asks | What we do | State |
|---|---|---|---|
| COPPA: who is a child | Under 13 ([312.2](https://www.law.cornell.edu/cfr/text/16/312.2)) | `child` band is age 12; under 12 refused | – |
| Mixed audience | Learn age **before** collecting personal information ([312.2](https://www.law.cornell.edu/cfr/text/16/312.2)) | Birth month comes before the email address | G1 built |
| Neutral age question | Free choice, no hint at the right answer, no going back to change it ([FTC FAQ D.7, H.3](https://www.ftc.gov/business-guidance/resources/complying-coppa-frequently-asked-questions)) | Month and year; an answer under 13 is remembered on the phone | G2 built |
| Verifiable parental consent | Before collection, use or disclosure ([312.5](https://www.law.cornell.edu/cfr/text/16/312.5)) | Guardian first, then the child's email is enrolled | **G3 open**: no provider |
| Direct notice | Data, uses, disclosures, how to consent, link to the policy, deletion if no consent ([312.4(c)](https://www.law.cornell.edu/cfr/text/16/312.4)) | Shown before consent starts; its version is stored with the consent | G4 built; a lawyer must approve the text |
| Online notice | Operator name, address, phone and email; data; disclosures; retention; parent's rights ([312.4(d)](https://www.law.cornell.edu/cfr/text/16/312.4)) | `site/privacy.html` | Owner details |
| Retention | Written policy with purpose, need and deletion time; never indefinite ([312.10](https://www.law.cornell.edu/cfr/text/16/312.10)) | `PRIVACY.md`, applied by `purge_expired()` | G5 built; the daily job is not scheduled |
| Security program | Written, named coordinator, yearly risk review, written assurances from vendors ([312.8](https://www.law.cornell.edu/cfr/text/16/312.8)) | – | Owner |
| Parent's rights | Review, delete, stop further collection | `child_export`, `child_delete`, `child_revoke_consent` | G6 built |
| Play Families | Online-safety reminder before a child exchanges messages; adult controls ([policy](https://support.google.com/googleplay/android-developer/answer/9893335)) | Guardian approves people and can pause sending; reminder before the first letter | G7 built |
| Strangers | Apps focused on chatting with strangers must not target children (same policy) | No Note ID or lookup for minors; invitation only; teens see `other_is_adult` | – |

### Consent method
"Email plus" and "text plus" are allowed only when the child's information is **not disclosed**
([312.5(b)(2)(viii)–(ix)](https://www.law.cornell.edu/cfr/text/16/312.5)). Here a child's name and letters are released to
other people, which the definition of "disclose" appears to cover. **Do not use either.** This is our reading; the rule has no
example about private messages between approved people, so a lawyer should confirm it.

What remains: a signed form; a payment that notifies the account holder of each transaction; a staffed call or video call;
ID checked against a database; knowledge questions; photo ID matched to a face. A card number with no charge is not enough
alone (FAQ I.5), and an app store password is not enough either (FAQ I.10).
Sharing with approved people is the service itself, so a separate "no disclosure" choice appears unnecessary (FAQ I.9), but
the notice must describe the sharing clearly.

### February 2026 FTC policy statement
The FTC said it will not bring COPPA cases against general and mixed-audience services that collect information **only to
determine age**, if they limit its use, delete it promptly, give notice, secure it, vet vendors and use a reasonably
accurate method ([FTC, 2026-02-25](https://www.ftc.gov/news-events/news/press-releases/2026/02/ftc-issues-coppa-policy-statement-incentivize-use-age-verification-technologies-protect-children)).
It does not replace parental consent, and does not cover collecting an email before asking age.

## Store age signals and state law

| Place | Status | Source |
|---|---|---|
| Texas SB 2420 | **In force.** Apple applies it to new accounts since 2026-06-04; Google returns signals. A December page says the appeal is undecided (secondary source) | [Apple](https://developer.apple.com/news/?id=sg176nne), [Google](https://developer.android.com/distribute/age-appropriate-experiences/regional-protections), [status](https://settlementinsight.com/texas-app-store-accountability-act-lawsuit) |
| California AB 1043 | Starts **2027-01-01**. Developers request the signal at download and launch. We could not open the statute itself | [Google](https://developer.android.com/distribute/age-appropriate-experiences/regional-protections), [vendor summary](https://didit.me/blog/california-digital-age-assurance-act-2026/) |
| Alabama HB 161 | Effective **2027-01-01**; Google expects signals around mid-2027 | [Hunton](https://www.hunton.com/privacy-and-cybersecurity-law-blog/alabama-enacts-app-store-accountability-act-requiring-age-verification), Google above |
| Utah SB 142 / HB 498 | Developer duties **2027-05-06** | [FPF chart](https://fpf.org/wp-content/uploads/2026/06/FPF-Legislation-TX-UT-LA-App-Store-Accountability-Act-Comparison-Chart.pdf) |
| Louisiana HB 570 / HB 977 | **2027-07-01** | FPF chart |

What the app does (**G8**, `src/data/ageSignal.ts` and `apply_age_signal`):
- Asks the store once each time the app starts with an account open, on both systems, with `expo-age-range`
  ([SDK 58](https://docs.expo.dev/versions/v58.0.0/sdk/age-range/)). The iOS entitlement is in `app.config.ts`.
- The **younger** of the signal and the birth month counts. Utah and Louisiana require the lowest category for safety
  features. A value sent by a phone can be tampered with, so it may lower access but never raise it.
- An adult lowered to teen loses the Note ID, lookup and any guardian role. An appeal can restore the age group.
- The phone sends only the highest age the range allows. The server keeps the resulting group and the one before, not the range.
  Google forbids using the signal for analytics or profiling ([terms](https://developer.android.com/google/play/age-signals/overview)).
- "Declined" and "unavailable" mean unknown, not adult: the birth month stands. After a "no" we wait 30 days before asking again.

**Social media laws.** Florida's definition needs heavy use by under-16s, algorithmic selection and features such as
infinite scroll, and excludes services that are only direct messaging
([501.1736](https://www.flsenate.gov/laws/statutes/2024/501.1736)); The Note appears to fall outside. We could not confirm a
messaging exclusion in **Tennessee**, **Nebraska** or **Virginia**; the last two are partly tied up in court. Ask the lawyer.

## What to hold back

| Hold back | Until |
|---|---|
| Age 12, everywhere | Provider (G3), approved notices, legal review, staffed moderation |
| Any US production release | Age signals (G8) are tested in both real stores. Texas applies now, California from 2027-01-01. We know of no per-state release setting in the stores, and asking for location to exclude states would collect more data |
| Teen accounts in Tennessee, Nebraska and Virginia | A lawyer's view. If the answer is no: ask for the state at sign-up, or launch 18+ first |
| Countries outside the US | Separate review (UK and EU children's rules, France's encryption declaration) |
| Paid items | A parental approval flow for significant changes |

## Outside help needed
- **Consent provider.** PRIVO, k-ID and SuperAwesome are candidates; we found no public price for any. Ask for: the method
  used, proof it fits 312.5(b)(2) for services that **disclose**, a signed webhook, what they keep, and written security
  assurances.
- **Lawyer.** Consent method; whether the service is mixed audience; the notices; teens in states with social media laws;
  whether the terms bind a minor without store parental consent; NCMEC and Take It Down procedures; guardian identity and
  custody disputes.

## State of the code (G1–G9)
Tests ran against the local server. Nothing here has run on a hosted server, on an iPhone or with a real store account.

| | Built | Evidence | Not tested, or missing |
|---|---|---|---|
| **G1** Age before email | Age screen first. The sign-up hook refuses a 12-year-old nobody enrolled | `age.test.tsx`, `auth.test.mjs`, phone journey 01 | The hook on a hosted project |
| **G2** No second try | An answer under 13 stays on the phone, also after signing out | `hooks.test.tsx` | Reinstalling the app clears it |
| **G3** Consent provider | **Open.** Only the signed webhook and `consent_record` exist | `family.test.mjs`, `consent-webhook.test.ts` | Provider, its adapter, a real check |
| **G4** Direct notice | Shown first, version stored | `data.test.tsx`, `family.test.mjs` | Lawyer's approval. Nothing asks a parent again when the notice changes |
| **G5** Deletion periods | `purge_expired()` | `safety.test.mjs`: past and just short of each period | **Nothing runs it until the daily job is scheduled** |
| **G6** Child export | What we hold about the child and what the child wrote; no letters by others | `family.test.mjs` | – |
| **G7** Safety reminder | At the start and before a minor's first letter. Accepting asks "Do you know this person in real life?" | `people.test.tsx` for accepting | No test covers the reminder itself |
| **G8** Store age signals | See above | `device.test.ts`, `account.test.mjs`, `live.test.ts`, with made-up signals | **Both real stores**, and which upper bound iOS sends |
| **G9** Guardian leaves or is suspended | Counts as consent withdrawn; the delete screen says so | `family.test.mjs`, `release.test.tsx` | – |

At 13, guardian control ends automatically. The guardian reads this in Family and in the notice, the child in
their own settings. The database ends it on the first day of the month after the birthday, because only the month is known.

## Child safety standards
Google's child safety standards policy covers apps in the **Social** and **Dating** categories, plus anonymous and random chat
([policy](https://support.google.com/googleplay/android-developer/answer/14747720)). We plan to list under Communication, so it
may not formally apply. We plan to meet it anyway: published standards (`site/child-safety.html`), in-app reporting, a process
for abuse material, and a named contact, which the owner must supply.
