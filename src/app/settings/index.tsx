import { useRouter } from 'expo-router';

import { useAccount } from '@/data';
import { AppVersion } from '@/features/help/AppVersion';
import { Page, Rows, WaitingPage } from '@/features/settings/parts';
import { SignOutRow } from '@/features/settings/SignOut';
import { Avatar, ListRow } from '@/ui/components';
import { routes, type SettingsPage } from '@/ui/routes';

const THEMES = { system: 'Like phone', light: 'Light', dark: 'Dark' } as const;

export default function SettingsScreen() {
  const router = useRouter();
  const account = useAccount();
  if (!account) return <WaitingPage title="Settings" />;
  const { profile, preferences, reports, children } = account;
  const waiting = children.reduce((sum, child) => sum + child.pending.length, 0);
  const open = (page: SettingsPage) => () => router.push(routes.settingsPage(page));
  return (
    <Page title="Settings">
      <Rows>
        <ListRow
          title={profile.display_name} subtitle="Account, email and devices"
          leading={<Avatar id={profile.avatar} size={52} />} onPress={open('account')}
        />
      </Rows>
      <Rows>
        <ListRow
          title="Personalize" subtitle="Paper, envelope, stamp and seal" icon="palette"
          onPress={() => router.push(routes.personalize)}
        />
        <ListRow title="Stamp book" icon="stampBook" onPress={() => router.push(routes.stamps)} />
      </Rows>
      <Rows>
        <ListRow title="Appearance" icon="sun" value={THEMES[preferences.theme]} onPress={open('appearance')} />
        <ListRow title="Notifications" icon="bell" onPress={open('notifications')} />
        <ListRow title="Accessibility" icon="sparkle" onPress={open('accessibility')} />
      </Rows>
      <Rows>
        <ListRow title="Privacy" subtitle="Who can reach you, and your data" icon="lock" onPress={open('privacy')} />
        {profile.age_band === 'adult' ? (
          <ListRow
            title="Family" icon="family" onPress={() => router.push(routes.family)}
            subtitle={
              waiting === 0 ? 'For parents and guardians' : waiting === 1 ? '1 request to look at' : `${waiting} requests to look at`
            }
          />
        ) : null}
        <ListRow
          title="Your reports" icon="flag" value={reports.length > 0 ? String(reports.length) : undefined}
          onPress={open('reports')}
        />
        <ListRow title="Help and contact" icon="help" onPress={() => router.push(routes.help)} />
      </Rows>
      <Rows><SignOutRow /></Rows>
      <AppVersion />
    </Page>
  );
}
