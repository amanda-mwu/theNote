# Design system

A boutique stationery shop: folded paper, wax, stamps, handwriting. Quiet chrome, characterful objects, and the
person's words always largest and clearest. Everything is original vector work in code.

| Where | What |
|---|---|
| `src/ui/theme` | Colours, type, spacing, stationery, `ThemeProvider`, `useTheme()` |
| `src/art` | Icons, avatars, stamps, seals, envelopes, stationery drawings, illustrations |
| `src/ui/components` | Everything screens are built from |
| `assets` | Icon family, splash, store graphic, made by `scripts/build-assets.mjs` |

## Setup

```tsx
const [ready] = useFonts(fontMap);                       // from src/ui/theme
<SafeAreaProvider>
  <ThemeProvider mode={prefs.theme} reducedMotion={!prefs.animations}>
    <ToastProvider bottomOffset={64}>…</ToastProvider>
  </ThemeProvider>
</SafeAreaProvider>
```

`reducedMotion` only turns motion off; false or undefined follows the system setting.

## Rules

- **Colour:** read tokens from `useTheme().colors`; never write a hex in a screen. Every `xSoft` has its `onXSoft`.
  Text on stationery uses `stationery(id).ink`, `inkMuted` or `accent`; text on envelopes uses `envelope(…).ink`.
  All these pairs are at least 4.5:1 in both modes; control outlines, focus and person rings at least 3:1.
- **Dark mode** is evening light: plum-brown page, cream ink, deep-toned paper. Midnight paper is dark in both modes.
- **Type:** Fraunces for headings and questions, Nunito Sans for everything else, Caveat (`hand`) only for names,
  sign-offs and the months in the Archive. Each weight is its own family, so never set `fontWeight`.
- **Text size:** reading text grows to 200%; what starts large stops earlier (`maxFontScale`: `display` 1.5, `hand` 1.6,
  `title` 1.7, `heading`, `question` and `handSmall` 1.8). `Text` and the fields apply it themselves with `scaleText`, never
  the system: Android 14 scales font size and line height apart and cuts the tails of letters. From 140%,
  `largeText` is true: stack side-by-side layouts. Never fix the height of something that holds text.
- **State** is never colour alone: a tick, a filled icon, a heavier weight or words go with it.
- **Keyboard:** press targets are `Tap`, never `Text onPress`: Android gives that the focus, but Enter does nothing. What fills a card takes
  `ring="inside"`.
- **Touch:** 48 by 48 at least. **One primary button** per screen. Do not nest cards.
- **Hearts and pink** are options, not the theme. Reach for paper, sage, butter and ink first.

## Tokens

Spacing `xxs 2 · xs 4 · sm 8 · md 12 · lg 16 · xl 24 · xxl 32 · xxxl 48`. Radii `paper 6 · sm 10 · md 14 · lg 20 · sheet 26 · pill`.
Motion in ms `quick 200 · base 280 · gentle 380 · slow 550`. Shadows `paper · raised · floating` (as `boxShadow`).

## Components

**Page.** `Screen` handles safe areas, keyboard, scrolling and the 600 px reading width. Use `scroll={false} padded={false}`
around a FlatList and `insideTabs` on tab screens. `Header` takes `onBack` or `onClose`, `actions`, and `large` for root screens.

```tsx
<Screen header={<Header title="Write" onClose={close} />} footer={<Button label="Seal and send" icon="send" onPress={send} />}>
  <LetterPaper stationery={paper}>
    <LetterInput stationery={paper} label="Your note" value={text} onChangeText={setText} />
    <CharacterCount value={text} limit={LIMITS.note} color={stationery(paper).inkMuted} />
  </LetterPaper>
</Screen>
```

**Letters.** `LetterPaper` shows `greeting`, `body`, `signature` or any children.
`EnvelopeCard` is the list item: pass `caption` ("A note from") with its `icon` (`note`, `questions` or `write` for an answer), `name`, a formatted `date`, `opened`, and `status` with
`statusIcon`. It builds its own spoken label. The status is always the reader's own state, never the other person's.

**Forms.** `TextField`, `TextArea` (`label`, `helper`, `error`, `limit`; `icon` replaces the visible label, for search only), `CodeInput` (`onComplete` fires on the last digit,
also after paste), `SwitchRow`, `SegmentedControl`, `Chip` (`role="radio"` for one of many), and the pickers.
Horizontal pickers bleed 16 px to both sides, so place them directly in a padded `Screen`.

**Feedback.** `useToast().show({ message, tone, action })`, `Banner`, `OfflineBanner`, `ConfirmDialog` (name the action, say who is
affected), `Sheet`, `EmptyState`, `ErrorState`, `EnvelopeListSkeleton`, `Skeleton`.

**Active tab icon:** `<Icon name="note" color={colors.primary} tint={colors.primarySoft} />` plus a bold label.

## Motion

| Component | Behaviour | Reduced motion |
|---|---|---|
| `EnvelopeOpening` | 2.36 s after a tap: the envelope (`stamp`, `name`) turns over, the seal breaks, the sheet comes out and unfolds in three, then the words (`children`), then `after`. Without a stamp it lies on its back already. A second tap skips. `onOpen` fires at the tap, `onOpened` at the end | 200 ms fade |
| `PutAway` | The page shrinks and sinks away, then `onDone` | 200 ms fade |
| `EnvelopeSealing` | 3 s from mount: fold, insert, flap, wax, turn, stamp, then `onDone` once. Remount with a new `key` | Finished envelope, 0.9 s |
| `FavoriteButton` | Heart fills, small petals fly off; `celebrate={false}` leaves them out. Can be pressed again at once | Instant |

No step is longer than 550 ms. A tap during opening or sealing jumps to the end. Start sending when sealing starts, and do
not make the network wait for the animation. Everything runs on the UI thread. Vibration is a callback: `onHaptic(cue)`
with `tap`, `soft`, `seal` or `success`; screens decide whether to vibrate.

The system's own progress spinner (`ActivityIndicator`, in a loading `Button`) is not affected by the app's motion switch.

Put `EnvelopeOpening` at the top of its container: its height changes when the letter takes over.

## Artwork

All art is silent to screen readers; the control or heading beside it carries the meaning. The app picks the
stamp of a letter to suit its paper (`src/domain/stamps.ts`); no page offers a choice. Envelope layers from back to front: `EnvelopeBack`, `EnvelopeFlapOpen`, letter, `EnvelopeFront`,
`EnvelopeFlapClosed`, seal; `EnvelopeFace` is the address side. They share a 300 by 200 grid.
Illustrations share an arch and a wooden ledge at y = 158 on a 240 by 180 grid. Colours inside drawings come from `src/art/inks.ts`.

To add a stamp, seal, paper or avatar: add the id to `src/domain/catalog.ts`; TypeScript then lists every table to extend. A new stamp also
goes into `PAPER_STAMPS` in `src/domain/stamps.ts`, a new id of any kind into the database ([DATABASE.md](DATABASE.md#changing-the-schema)).

## App icon

`npx -y -p playwright-core node scripts/build-assets.mjs` redraws everything. The mark is an envelope with one long diagonal
fold and a flower seal off centre; keep the script and `BrandMark.tsx` in step. Pictures go to `assets/images`,
the Play feature graphic to `assets/store`, vectors to `assets/source` (`feature-post.svg` is an input).
