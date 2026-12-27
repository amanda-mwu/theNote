import { Image, StyleSheet, View } from 'react-native';

import type { MailboxColorId } from '../domain/catalog';

/** The pictures of the widgets (docs/WIDGET.md), the same files. Closed, and open with a note. */
const PICTURES: Record<MailboxColorId, Record<'light' | 'dark', { closed: number; open: number }>> = {
  forest: {
    light: { closed: require('../../modules/mailbox-widget/art/drawable-nodpi/mailbox_forest_closed_light.webp'), open: require('../../modules/mailbox-widget/art/drawable-nodpi/mailbox_forest_open_light.webp') },
    dark: { closed: require('../../modules/mailbox-widget/art/drawable-nodpi/mailbox_forest_closed_dark.webp'), open: require('../../modules/mailbox-widget/art/drawable-nodpi/mailbox_forest_open_dark.webp') },
  },
  dusty_blue: {
    light: { closed: require('../../modules/mailbox-widget/art/drawable-nodpi/mailbox_dusty_blue_closed_light.webp'), open: require('../../modules/mailbox-widget/art/drawable-nodpi/mailbox_dusty_blue_open_light.webp') },
    dark: { closed: require('../../modules/mailbox-widget/art/drawable-nodpi/mailbox_dusty_blue_closed_dark.webp'), open: require('../../modules/mailbox-widget/art/drawable-nodpi/mailbox_dusty_blue_open_dark.webp') },
  },
  burgundy: {
    light: { closed: require('../../modules/mailbox-widget/art/drawable-nodpi/mailbox_burgundy_closed_light.webp'), open: require('../../modules/mailbox-widget/art/drawable-nodpi/mailbox_burgundy_open_light.webp') },
    dark: { closed: require('../../modules/mailbox-widget/art/drawable-nodpi/mailbox_burgundy_closed_dark.webp'), open: require('../../modules/mailbox-widget/art/drawable-nodpi/mailbox_burgundy_open_dark.webp') },
  },
  cream: {
    light: { closed: require('../../modules/mailbox-widget/art/drawable-nodpi/mailbox_cream_closed_light.webp'), open: require('../../modules/mailbox-widget/art/drawable-nodpi/mailbox_cream_open_light.webp') },
    dark: { closed: require('../../modules/mailbox-widget/art/drawable-nodpi/mailbox_cream_closed_dark.webp'), open: require('../../modules/mailbox-widget/art/drawable-nodpi/mailbox_cream_open_dark.webp') },
  },
  burnt_orange: {
    light: { closed: require('../../modules/mailbox-widget/art/drawable-nodpi/mailbox_burnt_orange_closed_light.webp'), open: require('../../modules/mailbox-widget/art/drawable-nodpi/mailbox_burnt_orange_open_light.webp') },
    dark: { closed: require('../../modules/mailbox-widget/art/drawable-nodpi/mailbox_burnt_orange_closed_dark.webp'), open: require('../../modules/mailbox-widget/art/drawable-nodpi/mailbox_burnt_orange_open_dark.webp') },
  },
  espresso: {
    light: { closed: require('../../modules/mailbox-widget/art/drawable-nodpi/mailbox_espresso_closed_light.webp'), open: require('../../modules/mailbox-widget/art/drawable-nodpi/mailbox_espresso_open_light.webp') },
    dark: { closed: require('../../modules/mailbox-widget/art/drawable-nodpi/mailbox_espresso_closed_dark.webp'), open: require('../../modules/mailbox-widget/art/drawable-nodpi/mailbox_espresso_open_dark.webp') },
  },
};
const NOTE = { light: require('../../modules/mailbox-widget/art/drawable-nodpi/mailbox_mail_note_light.webp'), dark: require('../../modules/mailbox-widget/art/drawable-nodpi/mailbox_mail_note_dark.webp') };

export interface MailboxArtProps { color: MailboxColorId; look: 'light' | 'dark'; size: number; note?: boolean }

/** The mailbox of the home screen. Decorative: whoever uses it says what it is. */
export function MailboxArt({ color, look, size, note = false }: MailboxArtProps) {
  const box = { width: size, height: size };
  const picture = PICTURES[color][look];
  return (
    <View style={box} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Image source={note ? picture.open : picture.closed} style={box} fadeDuration={0} />
      {note ? <Image source={NOTE[look]} style={[StyleSheet.absoluteFill, box]} fadeDuration={0} /> : null}
    </View>
  );
}
