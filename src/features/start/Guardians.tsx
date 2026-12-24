import { useState } from 'react';
import { StyleSheet } from 'react-native';

import { config, type Enrollment } from '@/data';
import { Points, Rows, SiteRow } from '@/features/settings/parts';
import { Button, Card, Text, useAnnounce } from '@/ui/components';

/** `guardian_email_hint` is the partly hidden, verified address: a name alone can be made up. */
export type Offer = Enrollment & { guardian_email_hint?: string | null };

export interface GuardiansProps {
  offers: readonly Offer[];
  busy: boolean;
  onAccept: (offer: Offer) => void;
  /** Leave without agreeing to anybody. */
  onStop: () => void;
}

/** Who says they look after this person. Each offer is agreed to by itself; none is ever chosen beforehand. */
export function Guardians({ offers, busy, onAccept, onStop }: GuardiansProps) {
  const [unknown, setUnknown] = useState(false);
  const stopped = `We haven’t connected you with anyone. Please show this to a grown-up you trust. You can also write to us${
    config.supportEmail ? ` at ${config.supportEmail}` : ''
  }.`;
  useAnnounce(unknown ? stopped : undefined);
  if (unknown) {
    return (
      <>
        <Card style={styles.card}>
          <Text variant="subheading" accessibilityRole="header">Good that you stopped</Text>
          <Text accessibilityLiveRegion="polite">{stopped}</Text>
        </Card>
        <Rows><SiteRow page="support" title="Help and contact" icon="help" /></Rows>
        <Button label="Sign out" loading={busy} onPress={onStop} />
        <Button variant="quiet" label="Go back" disabled={busy} onPress={() => setUnknown(false)} />
      </>
    );
  }
  return (
    <>
      {offers.map((offer) => {
        const hint = offer.guardian_email_hint ? ` (${offer.guardian_email_hint})` : '';
        return (
          <Card key={offer.enrollment_id} style={styles.card}>
            <Text variant="bodyStrong">{`${offer.guardian_name}${hint} set up The Note for you.`}</Text>
            <Text>Is this your parent or guardian?</Text>
            <Button
              label="Yes, it is" accessibilityLabel={`Yes, ${offer.guardian_name}${hint} is my parent or guardian`} disabled={busy}
              onPress={() => onAccept(offer)}
            />
          </Card>
        );
      })}
      <Button
        variant="secondary" label={offers.length > 1 ? 'I don’t know any of them' : 'I don’t know this person'} disabled={busy}
        onPress={() => setUnknown(true)}
      />
      <Text variant="subheading" accessibilityRole="header">What a parent or guardian can do</Text>
      {/* Has to stay true: their copy (`child_export`) holds what the child wrote, never what others wrote. */}
      <Points
        items={[
          { icon: 'people', text: 'They decide who you can write with.' },
          { icon: 'shield', text: 'They can pause or delete your account.' },
          { icon: 'download', text: 'They can ask for a copy of what you wrote. What others write to you isn’t in it.' },
        ]}
      />
    </>
  );
}

const styles = StyleSheet.create({ card: { gap: 10 } });
