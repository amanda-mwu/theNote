import { actions } from '@/data';
import { Problem, Rows, SiteRow } from '@/features/settings/parts';
import { useTask } from '@/features/settings/useTask';
import { useOwnData } from '@/features/start/ownData';
import { signOut } from '@/features/start/signOut';
import { Button, Header, Screen, Text } from '@/ui/components';

/** The terms changed since this person agreed to them. */
export default function Terms() {
  const { run, busy, error } = useTask();
  const { page, rows } = useOwnData();
  if (page) return page;
  return (
    <Screen
      header={<Header title="We updated our terms" large />}
      footer={
        <>
          <Problem message={error} />
          <Button label="Agree and continue" loading={busy} onPress={() => void run(actions.acceptTerms)} />
        </>
      }
    >
      <Text>Please have a look at what changed. Your letters are right where you left them and open again once you agree.</Text>
      <Rows>
        <SiteRow page="terms" title="Terms of use" icon="note" />
        <SiteRow page="guidelines" title="Community guidelines" icon="heart" />
        <SiteRow page="privacy" title="Privacy policy" icon="lock" />
      </Rows>
      <Text tone="muted">If you’d rather not agree, you can take your data with you.</Text>
      <Rows>{rows}</Rows>
      <Button variant="quiet" label="Sign out" disabled={busy} onPress={() => void run(signOut)} />
      <Text variant="caption" tone="muted" align="center">
        Signing out removes drafts and unsent letters from this device.
      </Text>
    </Screen>
  );
}
