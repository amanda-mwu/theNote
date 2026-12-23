import { useRouter } from 'expo-router';

import { useAccount } from '@/data';
import { Page, Points, Rows, Section, SiteRow, WaitingPage } from '@/features/settings/parts';
import { Card, ListRow, Text } from '@/ui/components';
import { routes } from '@/ui/routes';

export default function PrivacyScreen() {
  const router = useRouter();
  const account = useAccount();
  if (!account) return <WaitingPage title="Privacy" />;
  const { profile, invitations, blocked } = account;
  const adult = profile.age_band === 'adult';
  return (
    <Page title="Privacy">
      <Section title="Who can reach you">
        <Points
          items={[
            { icon: 'people', text: 'Only people you’ve accepted can write to you.' },
            adult
              ? {
                  icon: 'search',
                  text: profile.note_id_lookup
                    ? 'Adults who have your Note ID can ask to connect.'
                    : 'Requests by Note ID are off, so only an invitation works.',
                }
              : { icon: 'shield', text: 'Nobody can look you up. People need an invitation.' },
            { icon: 'envelope', text: 'Nobody is told if you opened, kept, deleted or reported a letter.' },
          ]}
        />
        <Rows>
          {adult ? (
            <ListRow
              title="Requests by Note ID" icon="search" value={profile.note_id_lookup ? 'On' : 'Off'}
              onPress={() => router.push(routes.settingsPage('account'))}
            />
          ) : null}
          {profile.age_band === 'child' ? null : (
            <ListRow
              title="Open invitations" icon="qr" value={String(invitations.length)} onPress={() => router.navigate(routes.people)}
            />
          )}
          <ListRow
            title="Blocked people" icon="block" value={String(blocked.length)}
            onPress={() => router.push(routes.settingsPage('blocked'))}
          />
        </Rows>
      </Section>

      <Section title="How your letters are kept">
        <Card variant="sunken">
          <Text>
            Letters are encrypted on the way, where they’re stored, and on your phone. They are not end-to-end encrypted, so
            the people who run The Note could technically read them. We look at a letter only when someone reports it or
            the law requires it.
          </Text>
        </Card>
        <Rows><SiteRow page="privacy" title="Privacy policy" icon="lock" /></Rows>
      </Section>

      <Section title="Your data">
        <Rows>
          <ListRow
            title="Get a copy" subtitle="Your letters, people and settings in one file" icon="download"
            onPress={() => router.push(routes.settingsPage('export'))}
          />
          <ListRow
            title="Delete account" icon="trash" tone="danger" onPress={() => router.push(routes.settingsPage('delete'))}
          />
        </Rows>
      </Section>
    </Page>
  );
}
