import { useRouter } from 'expo-router';

import { actions, usePreferences } from '@/data';
import { openPhoneSettings, Page, Problem, Rows, Section, WaitingPage } from '@/features/settings/parts';
import { useTask } from '@/features/settings/useTask';
import { Button, Card, LetterPaper, ListRow, SwitchRow, Text, useToast } from '@/ui/components';
import { routes } from '@/ui/routes';
import { useTheme } from '@/ui/theme';

export default function AccessibilityScreen() {
  const router = useRouter();
  const toast = useToast();
  const preferences = usePreferences();
  const { fontScale } = useTheme();
  const { run, error } = useTask();
  if (!preferences) return <WaitingPage title="Accessibility" />;
  return (
    <Page title="Accessibility">
      <Problem message={error} />
      <Section title="Motion">
        <Rows>
          <SwitchRow
            title="Reduce motion" value={!preferences.animations}
            subtitle="Envelopes fade instead of moving. If your phone already reduces motion, so do we."
            onValueChange={(reduce) => void run(() => actions.setPreferences({ animations: !reduce }))}
          />
        </Rows>
      </Section>
      <Section
        title="Text size"
        subtitle={`We follow your phone, up to twice the usual size. Your phone is set to ${Math.round(fontScale * 100)}%.`}
      >
        <LetterPaper
          stationery={preferences.stationery} minHeight={0} greeting="This is how a letter looks"
          body="The kettle is on, and I thought of you."
        />
        <Button
          label="Open phone settings" icon="settings" variant="secondary" onPress={() => void openPhoneSettings(toast)}
        />
        <Text variant="caption" tone="muted">
          On iPhone, look under Accessibility, then Display & Text Size. On Android, look under Display, then Font size.
        </Text>
      </Section>
      <Section title="Contrast">
        <Card variant="sunken">
          <Text>
            On every paper and envelope, the words stand out clearly from the background, and we never use color alone to
            say something. If bright pages tire your eyes, try the dark theme.
          </Text>
        </Card>
        <Rows>
          <ListRow title="Choose light or dark" icon="moon" onPress={() => router.push(routes.settingsPage('appearance'))} />
        </Rows>
      </Section>
      <Section title="Something hard to use?">
        <Rows>
          <ListRow title="Tell us" subtitle="We’d like to fix it." icon="help" onPress={() => router.push(routes.help)} />
        </Rows>
      </Section>
    </Page>
  );
}
