import * as Clipboard from 'expo-clipboard';
import { create } from 'qrcode';
import { memo, useMemo } from 'react';
import { Share, StyleSheet, View } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';

import { EnvelopeArt } from '@/art';
import { useAccount } from '@/data';
import type { InvitationWithCode } from '@/domain/types';
import { formatDate } from '@/features/settings/format';
import { Button, Card, Text, useToast } from '@/ui/components';
import { lightColors, useTheme } from '@/ui/theme';

import { groupCode, inviteLink } from './codes';

/** Empty border that cameras need, in modules. */
const QUIET = 4;

/** Always dark on light, also in dark mode: many cameras cannot read it the other way round. */
const QrCode = memo(function QrCode({ value, size, label }: { value: string; size: number; label: string }) {
  const { side, path } = useMemo(() => {
    const { modules } = create(value, { errorCorrectionLevel: 'M' });
    let d = '';
    for (let y = 0; y < modules.size; y++) {
      for (let x = 0; x < modules.size; x++) {
        if (modules.data[y * modules.size + x]) d += `M${x + QUIET} ${y + QUIET}h1v1h-1z`;
      }
    }
    return { side: modules.size + QUIET * 2, path: d };
  }, [value]);
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={label}>
      <Svg width={size} height={size} viewBox={`0 0 ${side} ${side}`}>
        <Rect width={side} height={side} rx={2} fill={lightColors.surface} />
        <Path d={path} fill={lightColors.ink} />
      </Svg>
    </View>
  );
});

export interface InvitationCardProps {
  invitation: InvitationWithCode;
  /** Set when a guardian made it for a child. */
  childName?: string | undefined;
}

/** A new invitation. The code can be seen only here: the server keeps no readable copy. */
export function InvitationCard({ invitation, childName }: InvitationCardProps) {
  const { colors, radii } = useTheme();
  const account = useAccount();
  const toast = useToast();
  const link = inviteLink(invitation.code);
  const web = link.startsWith('https:');
  const code = groupCode(invitation.code);

  const copy = async () => {
    await Clipboard.setStringAsync(code);
    toast.show({ message: 'Code copied.', tone: 'success' });
  };
  const share = async () => {
    try {
      await Share.share({
        // Many chat apps don't make the link tappable, so the code stands first and the steps work without the link.
        message: `${code} is your code to write to ${childName ?? 'me'} on The Note.\n\nNo app yet? Ask me for it. Then make an account, open People, tap “Add someone”, choose “I have a code” and type it in.\n\n${web ? 'This page helps you with it' : 'On some phones this link does it for you, once you have the app'}: ${link}`,
      });
    } catch {
      toast.show({ message: 'Sharing isn’t available here. You can copy the code instead.', tone: 'error' });
    }
  };

  return (
    <Card variant="raised" style={styles.card}>
      {account ? (
        <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <EnvelopeArt side="front" width={220} name="For you" {...account.preferences} />
        </View>
      ) : null}
      <Text variant="heading" align="center">An invitation from {childName ?? account?.profile.display_name ?? 'you'}</Text>
      <Button label="Share invitation" icon="share" onPress={share} style={styles.wide} />
      <View style={[styles.code, { backgroundColor: colors.surfaceSunken, borderRadius: radii.md }]}>
        <Text
          variant="title" align="center" selectable accessibilityRole="text"
          accessibilityLabel={`Code ${invitation.code.split('').join(' ')}`}
        >
          {code}
        </Text>
      </View>
      <Button label="Copy code" icon="copy" variant="secondary" onPress={copy} style={styles.wide} />
      <Text variant="subheading" align="center">In the same room?</Text>
      <QrCode value={link} size={208} label="QR picture of the invitation" />
      <Text variant="caption" tone="muted" align="center">
        They point their phone’s own camera at the picture and tap the link. {web ? 'It opens a page that shows what to do.' : 'They need The Note installed.'}
      </Text>
      <Text variant="caption" tone="muted" align="center">
        For one person, until {formatDate(invitation.expires_at)}. We can’t show this code again after you leave this
        page.
      </Text>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { alignItems: 'center', gap: 14 },
  code: { alignSelf: 'stretch', paddingVertical: 14, paddingHorizontal: 8 },
  wide: { alignSelf: 'stretch' },
});
