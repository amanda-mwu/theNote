import * as Clipboard from 'expo-clipboard';
import { useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';

import { config } from '@/data';
import { Icon } from '@/art';
import { appVersion, AppVersion } from '@/features/help/AppVersion';
import { QUESTIONS } from '@/features/help/questions';
import { UrgentHelp } from '@/features/help/UrgentHelp';
import { Page, Rows, Section, SiteRow } from '@/features/settings/parts';
import { Card, ListRow, Tap, Text, useToast } from '@/ui/components';
import { useTheme } from '@/ui/theme';

/** Also open to people who are not signed in. */
export default function HelpScreen() {
  return (
    <Page title="Help and contact">
      {QUESTIONS.map((group) => (
        <Section key={group.topic} title={group.topic}>
          <Rows>{group.items.map((item) => <Question key={item.q} question={item.q} answer={item.a} />)}</Rows>
        </Section>
      ))}
      <Contact />
      <UrgentHelp />
      <Section title="The fine print, in plain words">
        <Rows>
          <SiteRow page="guidelines" title="Guidelines" icon="heart" />
          <SiteRow page="child-safety" title="Child safety" icon="shield" />
          <SiteRow page="privacy" title="Privacy" icon="lock" />
          <SiteRow page="terms" title="Terms" icon="note" />
        </Rows>
      </Section>
      <AppVersion />
    </Page>
  );
}

function Question({ question, answer }: { question: string; answer: string }) {
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
  return (
    <View>
      <Tap
        accessibilityLabel={question} accessibilityState={{ expanded: open }} aria-expanded={open}
        onPress={() => setOpen(!open)} ring="inside" style={styles.question} pressedStyle={{ backgroundColor: colors.surfacePressed }}
      >
        <Text variant="bodyStrong" style={styles.fill}>{question}</Text>
        <Icon name={open ? 'chevronUp' : 'chevronDown'} size={19} color={colors.inkMuted} />
      </Tap>
      {open ? <Text tone="muted" style={styles.answer}>{answer}</Text> : null}
    </View>
  );
}

function Contact() {
  const toast = useToast();
  const address = config.supportEmail;
  if (!address) {
    return (
      <Section title="Contact us">
        <Card variant="sunken"><Text>This test build has no contact address.</Text></Card>
      </Section>
    );
  }
  const write = (subject: string, body = '') => async () => {
    try {
      await Linking.openURL(`mailto:${address}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`);
    } catch {
      await Clipboard.setStringAsync(address);
      toast.show({ message: `No email app found. We copied our address: ${address}` });
    }
  };
  return (
    <Section title="Contact us" subtitle="Please don’t send sign-in codes or private letters.">
      <Rows>
        <ListRow title="Write to us" subtitle={address} icon="envelope" onPress={write('A question about The Note')} />
        <ListRow
          title="Something isn’t working" subtitle="Opens an email you can finish" icon="warning"
          onPress={write(
            'A problem with The Note',
            `What happened?\n\n\nWhat did you expect?\n\n\nApp version ${appVersion}, ${process.env.EXPO_OS}`,
          )}
        />
      </Rows>
    </Section>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  question: { minHeight: 56, paddingHorizontal: 16, paddingVertical: 12, flexDirection: 'row', alignItems: 'center', gap: 12 },
  answer: { paddingHorizontal: 16, paddingBottom: 16 },
});
