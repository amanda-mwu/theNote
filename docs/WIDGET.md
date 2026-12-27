# The mailbox on the home screen

A widget for Android and iOS: a small mailbox that shows whether something unopened waits. It says what the dots in the app say, and no more.

## Who decides what
One place decides, in the app: `src/state/mailbox.ts`, with the rules in `src/domain/mailbox.ts`. It asks the same question as the dots (`AccountScope.unopened`, without quiet and blocked people) and
writes one small record. The widgets only draw that record. They know no rule, ask no server and hold no key.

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

### The pictures
`modules/mailbox-widget/art/drawable-nodpi/`, WebP, 640 by 640, transparent around the drawing. All lie exactly on top of each other. Made by `scripts/build-mailbox.mjs`.
1. `mailbox_{color}_closed_{light|dark}`: door closed, flag resting. Alone for `empty` and when nobody is signed in.
2. `mailbox_{color}_open_{light|dark}`: door open, flag raised. For everything else, with
3. `mailbox_mail_{mail}_{light|dark}` on top: the envelopes, already cut where the mailbox hides them.

### Taps
Every tap opens an address of the app. The app looks at the account that is open at that moment and decides where to go; the widget never does.

| Tap | Address |
|---|---|
| the mailbox, small and medium | `thenote://mailbox` |
| Notes, Questions, Write (medium) | `thenote://mailbox?go=notes`, `?go=questions`, `?go=write` |

### The native part
`modules/mailbox-widget`, module name `MailboxWidget`: `show(record: string)` stores the record in one step and redraws, `clear()` deletes it and redraws.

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

**Medium.** One row, centred vertically: 4 dp, the picture (square, as high as the card less 8 dp, at most 42% of the width), 10 dp, the column, 14 dp.
- Sentence: 17 sp serif, line height 1.3, at most two lines, one line when the card is lower than 140 dp. Text colour, left aligned.
- 8 dp below it the shortcuts: Notes, Questions, Write, 56 dp high, 4 dp apart, widths 50 : 68 : 46. A 20 dp icon over a 12 sp medium word. Write has no background and is muted.
- The whole height of a shortcut is its touch target, at least 48 dp. Everything else on the card opens the mailbox.

**What goes first**, checked in this order:
1. Column narrower than 160 dp: Write goes. Narrower than 120 dp: the words go, the icons stay, with their spoken names.
2. Text at 130% or more: Write and the icons go; Notes and Questions stay as words, 48 dp high.
3. Text at 160% or more: the sentence goes too, and Notes stands above Questions at full width. The mailbox still speaks its `label`.
4. The sentence does not fit whole in its lines, or the card is too low for it and the shortcuts: the sentence goes. Never cut it with dots, never shrink text or a touch target.

**Icons**, 24 by 24, no fill, line 1.75 with round ends and joins, the same as in `src/art/Icon.tsx`, written without arcs:
- `note`: `M6 3.5H14.2L19 8.3V19Q19 20.5 17.5 20.5H6.5Q5 20.5 5 19V4.5Q5 3.5 6 3.5ZM14 3.7V7.3Q14 8.5 15.2 8.5H18.8M8.5 12.5H15.5M8.5 16H13`
- `questions`: `M6 3.5H14.2L19 8.3V19Q19 20.5 17.5 20.5H6.5Q5 20.5 5 19V4.5Q5 3.5 6 3.5ZM9.7 10.3C9.7 9.03 10.73 8 12 8C13.27 8 14.3 9.03 14.3 10.3C14.3 11.1 13.9 11.87 13.2 12.3C12.4 12.8 12 13.3 12 14M12 16.7H12.01`
- `write`: `M12 20.8L6.7 11L9.2 3.7H14.8L17.3 11ZM12 20.8V13.2M13.6 11.6C13.6 12.48 12.88 13.2 12 13.2C11.12 13.2 10.4 12.48 10.4 11.6C10.4 10.72 11.12 10 12 10C12.88 10 13.6 10.72 13.6 11.6Z`
