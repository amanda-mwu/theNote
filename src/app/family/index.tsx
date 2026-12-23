import { useRouter } from 'expo-router';

import { useAccount } from '@/data';
import type { Child } from '@/domain/types';
import { AdultsOnly } from '@/features/family/AdultsOnly';
import { Page, Points, Rows, Section, WaitingPage } from '@/features/settings/parts';
import { Button, EmptyState, ListRow } from '@/ui/components';
import { routes } from '@/ui/routes';

const TITLE = 'Family';

function summary(child: Child): string {
  if (child.status === 'consent_revoked') return 'No permission, no access';
  if (child.status === 'invited') return 'Hasn’t joined yet';
  if (child.pending.length > 0) return child.pending.length === 1 ? '1 request to look at' : `${child.pending.length} requests to look at`;
  return child.sharing_enabled ? 'All set' : 'Sending is paused';
}

export default function FamilyScreen() {
  const router = useRouter();
  const account = useAccount();
  if (!account) return <WaitingPage title={TITLE} />;
  if (account.profile.age_band !== 'adult') return <AdultsOnly title={TITLE} />;
  const { children } = account;
  const start = () => router.push(routes.familyStart);
  return (
    <Page title={TITLE}>
      {children.length > 0 ? (
        <Section title="Your children">
          <Rows>
            {children.map((child) => (
              <ListRow
                key={child.enrollment_id} title={child.display_name} subtitle={summary(child)} icon="family"
                onPress={() => router.push(routes.child(child.enrollment_id))}
              />
            ))}
          </Rows>
        </Section>
      ) : (
        <EmptyState
          illustration="guardian" title="For a child who is 12"
          message="At 12, a parent or guardian sets up The Note together with their child."
        />
      )}
      <Points
        items={[
          { icon: 'people', text: 'You say yes to each person your child connects with.' },
          { icon: 'lock', text: 'You can’t read their letters. You can get a copy of what your child wrote.' },
          { icon: 'shield', text: 'You can pause sending, take back permission or delete the account.' },
          { icon: 'clock', text: 'At 13 your controls end. Teens can make an account on their own.' },
        ]}
      />
      <Button
        label={children.length > 0 ? 'Set up another child' : 'Set up for my child'}
        variant={children.length > 0 ? 'secondary' : 'primary'} onPress={start}
      />
    </Page>
  );
}
