# The mailbox on the home screen

A widget for Android and iOS: a small mailbox that shows whether something unopened waits. It says what the dots in the app say, and whether more than one of a kind waits.
What was tried, and on which phone: [2026-12-26](QA_RESULTS.md#the-mailbox-on-the-home-screen-2026-12-26), and [2026-12-30](QA_RESULTS.md#the-iphones-mailbox-looks-by-itself-2026-12-30) for the looks of the iPhone.

## Who decides what
One place decides, in the app: `src/state/mailbox.ts`, with the rules in `src/domain/mailbox.ts`. It asks the same question as the dots (`AccountScope.unopened`, without quiet and blocked people) and
writes one small record. The widgets draw that record and know no rule.

With the app closed, somebody else has to look. On Android the app itself is woken. On the iPhone the widget asks the server one question, and the server applies the same rule
(`mailbox_look`, [below](#the-look-on-the-iphone)). A newer word of the app always wins.

### The record
JSON text, version 1, replaced as a whole. No record (nobody signed in, or an unreadable one) is drawn as the closed forest green mailbox in the phone's own look.

| Field | Values |
|---|---|
| `v` | `1` |
| `mail` | `empty`, `note`, `notes`, `question`, `questions`, `answer`, `answers`, `note_question`, `note_answer`, `question_answer`, `everything` |
| `color` | `forest`, `dusty_blue`, `burgundy`, `cream`, `burnt_orange`, `espresso` |
| `look` | `system`, `light`, `dark`: the theme chosen in the app under Appearance |
| `line` | the short sentence of the medium size, one of two fixed ones |
| `label` | what a screen reader says about the mailbox; a fixed sentence for each value of `mail` |

`notes`, `questions` and `answers` mean "more than one". No number, name, id, date, text, address or key is ever in it.

On the iPhone two small files lie beside it. Each names the record it belongs to, and counts only as long as that record has not been replaced:

| File | Written by | Says |
|---|---|---|
| `ask.json` | the app | The widget may ask. Missing, unreadable or for another record: it may not |
| `look.json` | the widget | One value of `mail`, or that the server knows the key no longer |

### The pictures
`modules/mailbox-widget/art/drawable-nodpi/`, WebP, 640 by 640, transparent around the drawing. All lie exactly on top of each other. Made by `scripts/build-mailbox.mjs`.
1. `mailbox_{color}_closed_{light|dark}`: door closed, flag resting. Alone for `empty` and when nobody is signed in.
2. `mailbox_{color}_open_{light|dark}`: door open, flag raised. For everything else, with
3. `mailbox_mail_{mail}_{light|dark}` on top: the envelopes, already cut where the mailbox hides them.

### Taps
Every tap opens an address of the app. The app looks at the account that is open at that moment and decides where to go; the widget never does.
A tap opens no letter and marks none. A page with typed words that are saved nowhere stays open; a search does not count.

| Tap | Address |
|---|---|
| the mailbox, small and medium | `thenote://mailbox` |
| Notes, Questions, Write (medium) | `thenote://mailbox?go=notes`, `?go=questions`, `?go=write` |

The mailbox leads to Notes if a note waits, else to "For you" if a question does, else to "Answered" if an answer does, else to Notes.
On Android `plugins/newest-address.js` makes sure that the newest address counts ([DECISIONS.md](DECISIONS.md), 51).

### The native part
`modules/mailbox-widget`, module name `MailboxWidget`. An app built without it works, only without a mailbox.

| Call | Does | On |
|---|---|---|
| `show(record)` | Stores the record in one step and redraws. On the iPhone with a second value: whether the widget may ask | both |
| `clear()` | Deletes the record, on Android also the permission for looks, on the iPhone also the key and the last look, and redraws | both |
| `allowChecks(allowed)` | Whether the app may be woken to look for new letters | Android |
| `lookState()` | Whether a mailbox is on the home screen, the key that is there and its session, the record that lies there, and whether the widget may ask (`ask`) | iPhone |
| `allowLooks(key, session)` | Stores the key for the looks in the Keychain | iPhone |
| `canPin()`, `pin()` | Whether the home screen takes a widget from an app (Android 8 or newer, not every home screen), and asking it to put up the small one. The home screen asks the person | Android |

The color is chosen under Settings › Personalize and stays in the account's encrypted settings on this phone; the server does not know it.

## When the picture changes

| | Android | iPhone |
|---|---|---|
| **App open** | With every change the app stores: a letter arrives, is opened or put away, a person becomes quiet, another color or theme | The same |
| **App just left** | The same, as long as Android lets it run | The same, for the moments iOS lets it run |
| **App closed** | A look about every 4 hours, see below | The same, by the widget itself, see below |
| **Delayed by the phone** | Android decides when a look runs and may put it off, without a latest time. After "Force stop" there is none until the app is opened | iOS decides when a look runs and when it draws. 4 hours is the earliest time, not a promise |
| **Server unreachable** (computer off, another network) | The last picture stays. What is opened on this phone still counts | The same. The widget asks for another try after an hour |
| **Signed out, another person, account deleted on this phone** | Closed mailbox at once, before anything else | The same |
| **Session ended from another device, suspended** | Closed mailbox with the next look, or when the app is used | The same |

Until 2026-12-30 this page said that an iPhone could change with the app closed only by push messages and a paid Apple account. **That was wrong** ([DECISIONS.md](DECISIONS.md), 50 and 52).

### The look on Android
WorkManager wakes the app without a screen, and the app makes one ordinary sync (`Runtime.checkMail`). At most three minutes, then it ends.
- **Only if** a mailbox is on the home screen, an adult or a teen is signed in, there is a network, and the battery is not low. Removing the last mailbox or signing out ends the plan. It outlives a restart of the phone.
- **Not for children**: their account ends after a year without use, and a look would count as use ([PRIVACY.md](PRIVACY.md)).
- **It also sends what waits** in the outbox, and it renews the session: the list of devices then shows it under "Last connected". In our own tables it writes nothing else, except that the server moves
  somebody to the next age group when the birthday month has come, as with every call.
- No notification, and no permission is asked for. `FOREGROUND_SERVICE`, which WorkManager brings along, is blocked in `app.config.ts`.
- What it costs on the server: [OPERATING_COSTS.md](OPERATING_COSTS.md#the-mailbox-on-the-home-screen).

### The look on the iPhone
WidgetKit asks a widget for its next pictures (a "timeline"). Apple lets the widget [ask a server first and answer later](https://developer.apple.com/documentation/widgetkit/timelineprovider), and name the
[earliest time](https://developer.apple.com/documentation/widgetkit/keeping-a-widget-up-to-date) for the next round. So the widget looks by itself, without push and without starting the app.
- **When:** 4 hours after the last word of the app or the last look, plus up to 15 minutes. Being asked earlier, a second size or a new widget costs no request; all sizes share one. Apple names 40 to 70 rounds a day
  as typical for a widget that is often seen; ours needs about six.
- **Only if** a mailbox is on the home screen, an adult or a teen is signed in, and nothing waits in the outbox that would change the answer (something opened, put away or made quiet here): the server would still call it unopened.
- **Not** in Low Power Mode or Low Data Mode: the last picture stays, and the next try is an hour later. The same without a connection, or after any answer that is not clear.
- **Not for children**, as on Android. The server gives them no key and answers none.
- **It leaves no trace in our tables:** nothing is written, the session is not renewed, the look does not count as using the account, and nothing in the outbox is sent. The host's log sees a request like any other ([PRIVACY.md](PRIVACY.md)).

**A key that can only look.** The widget never gets the session. The app asks the server for a key (`create_mailbox_key`) and puts it into the Keychain, where only the app and the widget reach it: for this
phone only, readable after the first unlock. The key opens one function, `mailbox_look`. Its whole answer is one of the eleven values of `mail`, or `null`. No letter, number, name, id or time leaves the server.
- `null` means the key counts for nothing: unknown, session over, account suspended, or a child. The server does not say which. The widget then closes the mailbox and deletes the key.
- One key for each session, only as a hash on the server. It ends with the session, whoever ends it.
- Signing out, another person, or a suspension the app learns of: key, record and last look go before anything else. An answer that comes late belongs to a record that is gone, and is dropped.
- Signing out without a connection: the key is gone from the phone at once, on the server only when the session ends there.

**For tests only:** `MAILBOX_LOOK_MINUTES` (5 or more) shortens the 4 hours in a build that is not for production. A production build with it is refused.

### What an iPhone needs for it
No push, no server of Apple's and no payment for the look itself. The app and the widget share a folder through an app group, and
[the name of an app group also serves as a Keychain group](https://developer.apple.com/documentation/security/sharing-access-to-keychain-items-among-a-collection-of-apps), without another entitlement.

| Where | What is needed | State |
|---|---|---|
| **Simulator** | A Mac with Xcode, no account, no signing | Where it is tested: [QA_RESULTS.md](QA_RESULTS.md#the-iphones-mailbox-looks-by-itself-2026-12-30) |
| **Own iPhone, free Apple account** | Apple's table of [capabilities](https://developer.apple.com/help/account/reference/supported-capabilities-ios/) allows App Groups and Keychain sharing there (push not). The app [runs out after 7 days](https://developer.apple.com/support/compare-memberships/) and has to be installed again; 3 devices, 10 app ids | **Not proven for the whole app.** It also uses "declared age range", which that table does not name. Nobody has signed it this way |
| **App Store and TestFlight** | [Apple's program](https://developer.apple.com/programs/whats-included/), 99 USD a year. That is for giving the app to others, not for the look | Never tried |

## What others can see
- The record lies **outside the encrypted database**, because the home screen draws it while the app is closed: on Android in the app's private folder, on the iPhone, with the two files beside it, in a folder that only the app and the widget share. Both keep it out of backups.
- **Nobody learns of a look**, least of all the person who wrote.
- Whoever sees the home screen sees that something is unopened, whether it is a note, a question or an answer, and whether it is more than one of a kind. Never from whom, what it says or how many.
- **No lock screen version.** Android is told not to offer it there. iOS is asked not to offer it on the lock screen, in StandBy, in a car or on a Mac, and while the phone is locked the widget is written to draw the closed mailbox (read in the code, not tried).

## Limits
- A changed text size of the phone rearranges the widget at once if the app is running, otherwise the next time the app is used or looks.
- Neither phone promises a time. iOS gives a widget that is rarely seen fewer rounds.
- After a restart the iPhone's widget can read nothing until the phone was unlocked once. If iOS draws it before that, it shows the closed mailbox, tries again after 15 minutes, and is right as soon as the app is opened.
- iPhone: if the widget has heard of a letter and the app is then opened without a connection, the picture stays. But if the person then changes something it depends on, such as the color or the theme, the app writes its own older word: the mailbox shows what the app knows until the next sync or look.
- The two sizes on one iPhone can differ for up to about 15 minutes, because each has its own moment for the next look.
- Not tried: any physical phone, Android versions other than 16 and (briefly) 7, iOS versions other than 26.4, the battery over days.
- On Android a look was forced, not waited for. On the iPhone, a look that iOS started by itself, was seen three times in the simulator, with 5 minutes instead of 4 hours. The full 4 hours were not waited for.

## Look
Both platforms use these values; `look` decides between light and dark. Contrast on its own ground is in brackets.

| Value | Light | Dark |
|---|---|---|
| Card | `#FFF9F1` | `#30242C` |
| Text | `#30242D` (14.2) | `#F9EEE3` (13.0) |
| Muted text, and the word and icon of Write | `#64525F` (6.9) | `#D3C1C7` (8.6) |
| Shortcut background | `#F6ECE0` | `#4A3A44` |
| Shortcut word and icon | `#30242D` (12.7) | `#F9EEE3` (9.3) |

Card corners belong to the phone (Android below 12: 24 dp). Shortcut corners 14 dp. No outline, shadow, heading, app name or count.
Fonts of the phone: serif for the sentence, sans for the shortcuts. Raised or resting flag, open or closed door and the envelopes carry the state, never colour alone.

**Small.** Only the picture: square, centred, whole, 4 dp from the edge (iOS: switch the content margins off). The flag tip and the envelopes use the full square, so never crop it.

**Medium.** One row, centred vertically: 10 dp, the picture (square, as high as the card less 8 dp, at most 42% of the width), 4 dp, the column, 14 dp. The card can be made as low as 110 dp.
- Sentence: 17 sp serif, line height 1.3, at most two lines, one line when the card is lower than 140 dp. Text colour, left aligned.
- 8 dp below it the shortcuts: Notes, Questions, Write, 56 dp high, 4 dp apart, widths 50 : 68 : 46. A 20 dp icon over a 12 sp medium word. Write has no background and is muted.
- The whole height of a shortcut is its touch target, at least 48 dp. Everything else on the card opens the mailbox.

**What goes first**, checked in this order:
1. Column narrower than 180 dp (iPhone 160 pt, where the letters are smaller; there Write also goes from the text size xxLarge on): Write goes. Narrower than 120 dp: the words go, the icons stay, with their spoken names.
2. Text at 130% or more: Write and the icons go; Notes and Questions stay as words, 48 dp high.
3. Text at 160% or more, and from 130% in a column narrower than 160 dp: the sentence goes too, and Notes stands above Questions at full width. The mailbox still speaks its `label`.
4. The sentence does not fit whole in its lines, or the card is too low for it and the shortcuts: the sentence goes. Never cut it with dots, never shrink text or a touch target.

**Icons**, 24 by 24, no fill, line 1.75 with round ends and joins, the same as in `src/art/Icon.tsx`, written without arcs:
- `note`: `M6 3.5H14.2L19 8.3V19Q19 20.5 17.5 20.5H6.5Q5 20.5 5 19V4.5Q5 3.5 6 3.5ZM14 3.7V7.3Q14 8.5 15.2 8.5H18.8M8.5 12.5H15.5M8.5 16H13`
- `questions`: `M6 3.5H14.2L19 8.3V19Q19 20.5 17.5 20.5H6.5Q5 20.5 5 19V4.5Q5 3.5 6 3.5ZM9.7 10.3C9.7 9.03 10.73 8 12 8C13.27 8 14.3 9.03 14.3 10.3C14.3 11.1 13.9 11.87 13.2 12.3C12.4 12.8 12 13.3 12 14M12 16.7H12.01`
- `write`: `M12 20.8L6.7 11L9.2 3.7H14.8L17.3 11ZM12 20.8V13.2M13.6 11.6C13.6 12.48 12.88 13.2 12 13.2C11.12 13.2 10.4 12.48 10.4 11.6C10.4 10.72 11.12 10 12 10C12.88 10 13.6 10.72 13.6 11.6Z`
