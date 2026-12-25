# Store listing

Limits checked 2026-12-23: Apple [version information](https://developer.apple.com/help/app-store-connect/reference/app-information/platform-version-information)
(promotional 170, description 4,000, keywords 100 bytes, notes 4,000 bytes) and Google
[store listing](https://support.google.com/googleplay/android-developer/answer/9859152) (name 30, short 80, full 4,000).
Apple's 30-character name and subtitle and Google's 500-character release notes were not confirmed on those pages.

Apple bars words that suggest the main audience is children outside the Kids Category
([2.3.8, 5.1.4](https://developer.apple.com/app-store/review/guidelines/)). **Do not** choose the Kids Category or write "for kids".

## Text

**Name** (check it is free in both stores)
```name
The Note: Letters to Open
```

**Subtitle**
```subtitle
Open it in your own time
```

**Short description**
```short
Leave a note or question for someone you know. They open it when they’re ready.
```

**Promotional text**
```promo
Leave a little something for someone you love. Choose the paper, press the seal, and let them open it whenever they’re ready. No read receipts. No rush.
```

**Keywords**
```keywords
envelope,stationery,couples,family,friends,question,private,thoughtful,mailbox,stamp,love,kind,write
```

**Description**
```description
Leave a little something. Open it in your own time.

The Note is a quiet place to leave a note, or one good question, for someone you already know. They open it when they’re ready. You don’t see when, and that’s the point.

WRITE SOMETHING WORTH KEEPING
Choose your paper, envelope and seal. Write a few words or a whole page. It arrives as a letter, not one more message in a pile.

ASK A QUESTION
Some things are easier to ask on paper. Send one question and leave room for one answer, whenever it comes.

NO PRESSURE, ON PURPOSE
• No read receipts
• No “last seen” or typing dots
• No streaks, scores or deadlines
• No reminders that you owe someone a reply

JUST YOUR PEOPLE
There is no public directory and no feed. Connect with an invitation you share yourself. Adults can also turn on a Note ID for people who have it. Teens can only connect by invitation.

KEEP WHAT MATTERS
Save favorites, put letters away in the Archive, and search the ones you’ve kept.

IN YOUR HANDS
• Block or report someone at any time
• Download a copy of your data
• Delete your account in the app. Everything you wrote is removed from both mailboxes
• No ads and no tracking

Letters are encrypted on their way, where they are stored, and in the app’s database on your phone. They are not end-to-end encrypted.

For partners, friends, families and anyone you’d leave a note on the kitchen table for.
```

**Release notes, 1.0** (Google Play; Apple has no "What's New" for a first version)
```release
Hello! This is the first release of The Note. Leave a note or a question for someone you know, choose the paper, envelope and seal, and let them open it in their own time.
```

**Feature text** (for editorial requests)
```feature
The Note brings back the feeling of finding a letter left just for you. Every note has its own paper, envelope, stamp and wax seal, and the person who sent it never sees when it was opened. There are no receipts, streaks or feeds: only something kind, waiting until you’re ready.
```

| | Apple | Google |
|---|---|---|
| Category | Lifestyle; second: Social Networking | Communication |
| Price | Free, no purchases, no ads | Same |
| Territory | United States | United States |
| Links | Privacy, support | Privacy, account deletion, support email |

## Screenshots
Made-up people and letters only.

| # | Screen | Caption |
|---|---|---|
| 1 | Sealed envelope on Notes | Leave a little something |
| 2 | Composer with paper choices | Make it feel like you |
| 3 | Opening a letter | Open it when you’re ready |
| 4 | Question with one answer | Ask what’s hard to say |
| 5 | Archive, all correspondence, dark mode | Keep what matters |
| 6 | People and safety options | Only people you know |

The Android pictures belong in `assets/store/android` (1080 × 2160, taken on a virtual phone with `.maestro/extra/store.yaml` and `store-mina.yaml`). The iPhone
pictures (1320 × 2868) come from Apple's simulator at GitHub: start `.github/workflows/ios.yml` by hand with "store pictures" (`.maestro/ios/store.yaml`).
The iPhone set in `assets/store/ios` shows the present screens (2026-12-24). The Android set still shows earlier ones; new: TODO-FINAL.

Confirm sizes in each console. Google Play also asks for a feature graphic: an envelope on ivory with the name.

## Review walkthrough
Sign-in uses an emailed code, which a reviewer cannot read. One account may therefore sign in with a password. Make it as in
`DATABASE.md`, "Review account", and connect it to a second made-up account that has sent it a few letters. The password goes only
into the stores' review forms.

> The Note lets people who know each other exchange short letters. There is no feed, public profile or list of people. Nobody can
> write to someone who has not accepted them. Adults can turn on a Note ID; whoever has that exact ID can ask to connect.
> 1. Choose "I have an account", enter [OWNER TO CONFIRM: review address] and, in place of the code, the password in this form.
> 2. Notes: open the sealed note. Questions: open a question and answer it.
> 3. Write: choose a person, paper, envelope and seal, then send.
> 4. Report or block: from an open letter, or from the person's page.
> 5. Filter: a letter with abusive words is refused before sending.
> 6. Delete the account: in Settings. It asks for a fresh code; for this account, the password.
> 7. Contact details: in Settings.
>
> Ages: birth month is asked before an account is made. Teens have no searchable ID and connect only by invitation. Accounts
> for 12-year-olds need verified parental consent and are not available in this version.
> Encryption: HTTPS, and a locally encrypted database.

Check every step against the final build.

## Apple App Privacy (draft)
Same as the privacy manifest in `app.config.ts`; change both together. Tracking: **No.** Everything declared is linked to the person and used for **App Functionality** only.
Definitions: [Apple](https://developer.apple.com/app-store/app-privacy-details/).

| Type | Declare | Why |
|---|---|---|
| Email Address | Yes | Sign-in |
| Name | Yes | Display name |
| User ID | Yes | Account ID, Note ID |
| Emails or Text Messages | Yes | Letters and answers |
| Other User Content | Yes | Nicknames, labels, settings |
| Customer Support | Yes | Reports and appeals |
| Other Data Types | Yes | Age group; device signals of the sign-in check (Cloudflare Turnstile) |
| Location, contacts, photos, browsing, purchases, advertising data | No | Not collected |
| Diagnostics | No | Change if crash reporting is added |

The manifest also gives reasons for four [required-reason APIs](https://developer.apple.com/documentation/bundleresources/describing-use-of-required-reason-api). Check them against the first signed iPhone build.

## Google Data safety (draft)
Definitions: [Google](https://support.google.com/googleplay/android-developer/answer/10787469).

| Question | Answer |
|---|---|
| Collects data | Yes |
| Encrypted in transit | Yes |
| Deletion can be requested | Yes, in the app and on the web page |
| Personal info | Name, email, user IDs, other info (age group): collected, required |
| Messages: other in-app messages | Collected, required |
| App activity: other user-generated content | Nicknames, labels, reports: collected, optional |
| Shared with third parties | No. Letters go to the person chosen (user-initiated); hosts are service providers. **Owner to confirm for Cloudflare Turnstile**, which also uses its check for its own service; the IP address and device signals may have to be declared in both stores |
| Purposes | App functionality; account management; security |

## Age rating: Apple (draft)
[Definitions](https://developer.apple.com/help/app-store-connect/reference/age-ratings).

| Question | Answer |
|---|---|
| Messaging and Chat | **Yes** |
| User-Generated Content | **No**: defined as *broad distribution*; letters go to one person. Explain in the notes |
| Social media capabilities | **No**: no feed or discovery. [Answer required since September 2026](https://developer.apple.com/news/?id=tlur8uvi) |
| Shared Location; Dating and Relationships | **No.** [Due by 2027-01-12](https://developer.apple.com/news/?id=yxkh08us). Don't market it as a way to meet people |
| Unrestricted web access, advertising, gambling, loot boxes | No |
| Age assurance | Yes: the store age signal is used. Test it in the real store first |
| Parental controls | Only once age 12 is live |
| Violence, sexual content, drugs, horror, medical | None |

These answers may produce a rating below 13+. Choose a higher rating of **13+** if the form allows it, to match the terms.

## Age rating: Google (IARC draft)

| Question | Answer |
|---|---|
| Category | Communication |
| Users can interact or exchange content | Yes, privately with chosen people |
| Block and report | Yes |
| Shares location; digital purchases; gambling | No |
| Violence, sexual content, language, drugs in our content | No |

We could not see the exact IARC wording outside Play Console.

**Target audience:** 13–15, 16–17, 18+. Add 9–12 only when age 12 goes live. That brings in the
[Families policy](https://support.google.com/googleplay/android-developer/answer/9893335), and Google notes that apps allowing
direct interaction between users may not suit that group ([guidance](https://support.google.com/googleplay/android-developer/answer/9867159)).

## Technical requirements

| Requirement | State |
|---|---|
| Apple: Xcode 26 and the iOS 26 SDK ([since 2026-04-28](https://developer.apple.com/news/upcoming-requirements/)) | Check the build image |
| Google: target API 36 for new apps ([since 2026-08-31](https://support.google.com/googleplay/android-developer/answer/11926878)) | Expo's default here is 36; confirm in the built app |
| Google: 16 KB pages ([updates blocked from 2027-02-01](https://developer.android.com/guide/practices/page-sizes)) | Test, especially the encrypted database and its OpenSSL library |
| Export compliance | Expo's encrypted database is compiled to use Apple's own cryptography on iOS, so "encryption limited to that within the Apple operating system" looks right, with no documents to upload ([table](https://developer.apple.com/help/app-store-connect/reference/app-information/export-compliance-documentation-for-encryption)). Owner to confirm; a [yearly US self-classification report](https://developer.apple.com/documentation/security/complying-with-encryption-export-regulations) may still apply |
| Account deletion in the app and on the web | [Apple](https://developer.apple.com/support/offering-account-deletion-in-your-app/), [Google](https://support.google.com/googleplay/android-developer/answer/13327111) |
| New personal Play account | 12 testers for 14 days in a row ([Google](https://support.google.com/googleplay/android-developer/answer/14151465)) |
| Developer verification | Check in Play Console that the package is registered ([Google](https://android-developers.googleblog.com/2026/06/android-developer-verification.html)) |
