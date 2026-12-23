import { Linking, StyleSheet, View } from 'react-native';

import { Button, Card, Text, useToast } from '@/ui/components';

export type UrgentKind = 'general' | 'self_harm' | 'child_safety';

const NUMBERS = {
  emergency: { label: 'Call 911', url: 'tel:911', spoken: 'Call 9 1 1' },
  crisis: { label: 'Call 988', url: 'tel:988', spoken: 'Call 9 8 8' },
  crisisText: { label: 'Text 988', url: 'sms:988', spoken: 'Text 9 8 8' },
  children: { label: 'Call 1-800-843-5678', url: 'tel:+18008435678', spoken: 'Call 1 800 843 5678' },
} as const;

const HELP: Record<UrgentKind, { title: string; text: string; ways: (keyof typeof NUMBERS)[] }> = {
  general: {
    title: 'Is someone in danger right now?',
    text: 'In the US, call 911. If you’re thinking about hurting yourself, call or text 988, any time. We’re not an emergency service.',
    ways: ['emergency', 'crisis', 'crisisText'],
  },
  self_harm: {
    title: 'You don’t have to handle this alone',
    text: 'In the US, call or text 988, any time, for yourself or someone else. If someone is in danger right now, call 911. We’re not an emergency service.',
    ways: ['crisis', 'crisisText', 'emergency'],
  },
  child_safety: {
    title: 'Is a child in danger right now?',
    text: 'In the US, call 911. You can also reach the National Center for Missing & Exploited Children, any time. If this is about you: you are not in trouble, and it is not your fault.',
    ways: ['emergency', 'children'],
  },
};

/** Real help first, before any form. */
export function UrgentHelp({ kind = 'general' }: { kind?: UrgentKind }) {
  const toast = useToast();
  const { title, text, ways } = HELP[kind];
  return (
    <Card variant="sunken" style={styles.card}>
      <Text variant="subheading" accessibilityRole="header">{title}</Text>
      <Text>{text}</Text>
      <View style={styles.ways}>
        {ways.map((way) => {
          const { label, url, spoken } = NUMBERS[way];
          return (
            <Button
              key={way} label={label} accessibilityLabel={spoken} size="inline" variant="secondary"
              onPress={() =>
                void Linking.openURL(url).catch(() =>
                  toast.show({ message: `This device can’t do that. Use any phone: ${label.replace(/^\D+/, '')}.`, tone: 'error' }),
                )
              }
            />
          );
        })}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: 10 },
  ways: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});
