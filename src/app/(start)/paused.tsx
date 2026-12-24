import { actions, useSession } from '@/data';
import { ReleaseSection } from '@/features/family/Release';
import { Rows, Section, SiteRow } from '@/features/settings/parts';
import { Appeal } from '@/features/start/Appeal';
import { useOwnData } from '@/features/start/ownData';
import { UpdateNotice } from '@/features/start/UpdateNeeded';
import { signOut } from '@/features/start/signOut';
import { Button, Header, ListRow, Screen, Text } from '@/ui/components';
import { useRun } from '@/ui/useRun';

/** The account is suspended: appeal, take the data along, or leave. */
export default function Paused() {
  const { email, children } = useSession();
  const { run, busy } = useRun();
  const { page, rows } = useOwnData();
  if (page) return page;
  return (
    <Screen header={<Header title="Your account is paused" large />}>
      <UpdateNotice still="You can still write to our team, and delete your account." />
      <Text>
        Our safety team paused this account because something didn’t fit the guidelines. While it’s paused you can’t read or send
        letters here.
      </Text>
      <Section title="Do you see it differently?" subtitle="Tell us, and a person will look at it again.">
        <Appeal helper="Say what happened in your own words." />
      </Section>
      <Section title="Your account">
        <Rows>
          <ListRow title="Check again" icon="refresh" disabled={busy} onPress={() => void run(actions.refreshSession)} />
          <SiteRow page="guidelines" title="Community guidelines" icon="heart" />
          <SiteRow page="support" title="Help and contact" icon="help" />
          {rows}
        </Rows>
      </Section>
      <ReleaseSection items={children} />
      <Button variant="quiet" label="Sign out" loading={busy} onPress={() => void run(signOut)} />
      <Text variant="caption" tone="muted" align="center">Signed in as {email}</Text>
    </Screen>
  );
}
