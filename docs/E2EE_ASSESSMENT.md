# End-to-end encryption: should The Note have it?

Assessment only. Nothing here is built, and no cryptography is designed. Sources, versions and prices were read **2026-12-23**. Effort figures are
estimates, not quotes. Legal points are our reading; a lawyer decides.

**Short answer.** Not for the alpha, the beta or the first commercial release. Before a commercial release, add the middle option: letters
encrypted with a key held by a different provider than the database. The preparation it needs, a way to retire old apps, is built.

## For the owner, on one page

| | Today: the server keeps readable letters | Middle: key held by another provider | End-to-end |
|---|---|---|---|
| Who can read letters | You, as operator; whoever breaks in | You still can; a stolen database copy can't be read | Only the two people |
| Phone lost, mailbox kept | Everything comes back with an email code | Same | Nothing comes back without a saved key or a second phone |
| Mailbox lost | The saved recovery code, if one was made | Same | Same for the account; old letters need the saved key as well |
| Moving to a new phone | Sign in | Sign in | Sign in **and** key, or approve on the old phone |
| Keyword search | On the phone | On the phone | On the phone |
| Moderation | A report copies the letter on the server | Same | Only what the reporter's phone sends; the word check can be bypassed |
| Accounts with a guardian (age 12) | Works | Works | Unsolved: a guardian's right to look needs a key of its own |
| Storage | 1 | About 1.1 (a few dozen bytes a letter) | About 1.1 to 1.3, plus keys and an encrypted archive copy |
| Running cost | $0 to start | About $5 to 50 a month | Servers little; design and review very expensive |
| Changing to it later | – | One conversion of the database, 4 to 8 weeks | 5 to 9 months; old letters stay "from before" or are encrypted again by the phones |

The storage factors are estimates; everything else is explained below.

**Decide before real people join, because it is hard to take back:**
1. **What you promise.** Never say "nobody can read your letters", nor that an email code will always bring everything back.
2. **No server feature may read text**: no search, summary, preview or statistics on the server. Then both later designs stay possible.
3. **Old apps can be retired.** Built: the server names the oldest app it accepts.
4. **Age 12.** Opening it makes end-to-end encryption much harder. Decide on that together with the lawyer, not on the side.

Nothing else has to be built now. If the middle or the end-to-end design is ever wanted, it is cheapest to change over while there are few letters.

## What it would and wouldn't change
Today the server can read every letter ([PRIVACY.md](PRIVACY.md)). With end-to-end encryption only the two people's phones can. That protects
against a leaked database, a curious operator, the host, and an order to hand over text.

It does not protect against a stolen unlocked phone, a screenshot, the other person, or a changed app. It also fails against an operator who
hands out false keys, unless people compare them. **These stay visible either way:** who writes to whom, when, how often, note or question,
rough length, stamp and paper, email addresses, blocks, and each person's opened, favourite, archived and later marks. Padding could hide
length; a person's own marks and nicknames could be encrypted for themselves.

## The three designs

| | A. Today | B. Middle: key in a separate service | C. End-to-end |
|---|---|---|---|
| Who can read letters | Whoever controls the database | Whoever controls database **and** key service, so still the operator | The two people |
| Leaked copy or backup of the database | Letters exposed | Text safe; who and when exposed | Same as B |
| Leaked service key | Everything | It can still sign in as anyone and read letters account by account | Accounts, not old letters |
| Break-in to the running service | Exposed | Exposed while it lasts | Safe, unless false keys or a false app are sent out |
| Court order | Text and metadata | Text and metadata | Metadata; text only from reports |
| Someone takes over the mailbox | Reads everything | Reads everything | Gets the account and new letters, not old ones |
| New phone, email code only | Everything returns | Everything returns | **Nothing returns** without a recovery key, passkey or old phone |
| Offline for weeks | Works | Works | Works if the server keeps public keys and the encrypted letters |
| Search | On the phone | On the phone | On the phone: no loss |
| Word check | Server, can't be skipped | In the encrypting service, can't be skipped | On the phone; a changed app skips it |
| Reports | Server copies the letter | Same | Reporter's phone sends the copy |
| Guardian's export | Server | Server | Child's phone, or a key held by the guardian |
| Effort (one experienced engineer) | – | 4–8 weeks | 5–9 months, then outside review and fixes |
| Added cost | – | About $5–50 a month | Servers: little. Review: perhaps $40,000–150,000 (guess), again after big changes |

**About B.** A small service between app and database encrypts on the way in and decrypts on the way out; its key sits in, for example, AWS KMS
([$1 per key a month, $0.03 per 10,000 uses](https://aws.amazon.com/kms/pricing/)). A key in the same project is much weaker.
[Supabase Vault](https://supabase.com/docs/guides/database/vault) protects dumps, but the root key can be fetched through the project's
management API, and anyone allowed to use its decrypted view reads everything. B adds a part that can fail, and today's direct
calls to database functions would pass through it. **B must never be described as end-to-end.**

## Tools for C
No drop-in choice for Expo SDK 58 was found. Nothing below was built or run in this app.

- **MLS** ([RFC 9420](https://www.rfc-editor.org/rfc/rfc9420.html)), the open standard, suits several devices best.
  - [OpenMLS](https://github.com/openmls/openmls): MIT, 0.10.0 on 2026-12-22. [Audit published 2026-05](https://blog.openmls.tech/posts/2026-05-27-independent-audit/): 8 findings, one high, one low still open then; 0.10.0
    is newer than the audit. The project builds for iOS and Android but doesn't test there, and we would maintain the [native bridge](https://margelo.com/blog/building-e2e-encrypted-group-messaging-with-openmls).
  - [mls-rs](https://github.com/awslabs/mls-rs) (AWS): Apache-2.0 or MIT, 0.58.2 on 2026-12-19, says it has had no full outside audit; published phone bindings date from 2024.
  - [ts-mls](https://github.com/LukaJCB/ts-mls): MIT, TypeScript, 2.0.0 on 2026-11-30, no audit, React Native not mentioned. Prototype at most.
- **[libsignal](https://github.com/signalapp/libsignal)**: very active, but **AGPL-3.0** and "use outside of Signal is unsupported". Not for a closed app without another licence. An open app
  would have to accept AGPL terms, and store rules may conflict: ask a lawyer.
- **[vodozemac](https://github.com/matrix-org/vodozemac)** (Matrix, replaces Olm): Apache-2.0, 0.12.0 on 2026-12-02, audited 2022. [Weaknesses were alleged in 2026-02; Matrix disputes their impact](https://matrix.org/blog/2026/02/analysis-of-reported-issues-in-vodozemac/).
  Good for pairs, but we found no React Native package for it alone; a [full Matrix client package](https://www.npmjs.com/package/@unomed/react-native-matrix-sdk) would mean moving to a Matrix server.
- **[react-native-libsodium](https://github.com/serenity-kit/react-native-libsodium)**: MIT, works in Expo development builds, last release 2026-02-09, not confirmed for React Native 0.88, no audit of the
  wrapper found. **Building blocks, not a protocol:** combining them ourselves is designing cryptography and needs a specialist.
- **[expo-crypto](https://docs.expo.dev/versions/v58.0.0/sdk/crypto/)**, already installed: AES-GCM, no public-key functions.

**Key stores** keep a secret on one phone. Our values are bound to that device and left out of backups, so they don't solve recovery.
**Passkeys** can produce an encryption key ([library](https://github.com/f-23/react-native-passkey), iOS 18 and Android). SDK 58 supports iOS 16.4, so
some phones are left out. We found no Apple promise that the key is the same on every synced device, and moving between iPhone and Android is a gap.
They can be one way back, not the only one.

**What others do.** [Signal](https://signal.org/blog/introducing-secure-backups/): a 64-character key; lose it and the backup is gone. WhatsApp and
Messenger: a code or password guarded by [special hardware in several data centres](https://engineering.fb.com/2026/05/01/security/meta-strengthening-end-to-end-encrypted-backups/), or a passkey; we can't run that
hardware. Instagram [removed its optional encryption on 2026-05-08](https://www.theregister.com/security/2026/05/08/meta-u-turns-on-encryption-push-for-instagram-as-dms-go-plaintext/5235705), saying few people used it. A switch few people find is the worst of both.

## Where C collides with this product
1. **Recovery.** Sign-in is an email code. If that code also restored letters, the operator could too, and it would not be end-to-end. People must
   save a recovery key or passkey, or keep a second device. Some will lose the letters they came here to keep.
   MLS makes this sharper: a new device can't read what was sent before it joined, so an archive needs an encrypted backup on top. The backup
   then undoes much of the "old messages stay safe" benefit (forward secrecy).
2. **"A sender can't learn what the recipient did."** Common designs break this. Encrypting to each device shows a sender how many devices someone
   has and when they get a new one; "please send again" messages show that a letter was tried; "the security code changed" tells of a new phone.
   One key per person hides most of it, but a full reset must be announced or false keys go unnoticed. The owner would have to accept that exception.
3. **Checking keys.** The server hands out keys, so people must be able to compare them. An invitation link or QR code passed in person could
   carry a fingerprint. Requests by Note ID have no such channel and rely on trusting the first key.
4. **Reports.** The reporter's phone would send the letter. That copy alone proves nothing. *Message franking* binds the sent text so that a
   reported copy can be checked ([paper](https://eprint.iacr.org/2017/664)). We keep the encrypted letter with the authenticated sender, which makes this easier
   for us than for apps that delete messages, but the encryption must fit exactly one key; common AES-GCM does not, and
   [Facebook had to fix this](https://eprint.iacr.org/2019/016). Result: we could establish that this **account** sent this text. Others would have only our word, as today,
   and nothing proves which person held the phone. Only the reported letter should be sent.
5. **Children.** US law requires a report to NCMEC once we *know* of abuse, and
   [does not require scanning](https://www.law.cornell.edu/uscode/text/18/2258A), so C appears lawful. But we would know only what is reported, and the word check becomes advice. In
   2026-07 a Nevada court provisionally [barred Meta from misleading statements](https://ag.nv.gov/News/PR/2026/Attorney_General_Ford_Announces_Win_in_Case_Against_Meta/) to minors about how safe encryption is. With teens on board, get
   legal advice first.
6. **Age 12.** A parent may [review what was collected from the child](https://www.law.cornell.edu/cfr/text/16/312.6). Whether that covers text we can't read is a question for the lawyer.
   A key held by the guardian would let them read more than today, when the export holds only the child's own writing. Leaving children
   unencrypted would show their contacts that they are children. Unresolved: C should not ship with age 12 open until it is.
7. **Existing letters.** The server has already seen them, so C can't be retroactive. Either mark them "from before encryption", or let phones
   encrypt them again and delete the readable text and, a week later, its backups. People who never return stay on the old form. Both apps must be updated first.
8. **Stores.** Encryption that isn't Apple's own changes our export answer: [a French declaration](https://developer.apple.com/help/app-store-connect/reference/app-information/export-compliance-documentation-for-encryption/) if sold there, perhaps a US report.

**What users would lose with C:** getting everything back with just an email code, help from support with lost letters, a word check that
can't be bypassed, and some simplicity (a key to save, codes to compare). Search, deletion, stamps and offline reading stay.

## Recommendation

- **Private alpha (two people): A.** Tell both plainly that the operator can read letters. Two-step sign-in on the host; nobody opens the letters
  table. *Changes our mind:* they would only write honestly with C. Then wait; don't rush it.
- **Closed beta: A**. Ask testers whether they would keep a recovery key, and whether "the operator can read this" stops
  them. *Changes our mind:* more than one person with database access, or copies of it handled by others (your own encrypted backups are fine). Then do B at once.
- **Commercial release: B**, key at another provider, every use logged. Keep saying "not end-to-end encrypted". *Changes our mind:*
  - Go to C when all of this holds: people want it more than easy recovery; a specialist designs it and an outside firm reviews it; a lawyer
    clears teens; the owner accepts that some people lose everything. Skip B if C is firmly funded within about a year.
  - Stay on A if B can't be run reliably: losing its key loses every letter.

If C is chosen: for everyone, never a switch; MLS or what the specialist recommends, one key per person as others see it, a saved recovery key plus optional passkey.
The 5–9 months assume adults and teens only, no hardware vault, and an existing library. Several devices and recovery are the uncertain parts;
12 months would not surprise us. B's estimate assumes the present functions and tests are kept.

## Do now, cheaply
1. **Done: a way to retire old apps.** The server names the oldest app version it accepts, and older ones ask for an update. So a new kind of letter can
   be introduced without old apps showing gibberish.
2. **Later, together with B or C: an id for answers.** `send_answer` recognises a repeated answer by comparing its text, which encrypted text would break.
   An optional id can be added at that time; the version limit above then retires apps without it.
3. **Free habits.** Don't promise that an email code will always bring everything back. No server feature may depend on reading text (search, previews,
   summaries, statistics). Keep every text rule in `src/domain` as well as in the database.
4. **Not yet:** key tables, device lists or unused encryption code. They are easy to add later and would only be guesses today.

## What we don't know
No library was tested on a phone. The licence, child-privacy and state-law points need a lawyer. Review prices are guesses until quoted. We have no
evidence of how many of our users would lose a recovery key; the beta should tell us.
