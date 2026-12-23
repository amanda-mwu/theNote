import { useRouter } from 'expo-router';

import { EmptyState } from '@/ui/components';
import { routes } from '@/ui/routes';

import { Page } from '../settings/parts';

/** Deleted, or 13 by now. */
export function ChildMissing() {
  const router = useRouter();
  return (
    <Page title="Family">
      <EmptyState
        illustration="guardian" title="Nothing to look after here"
        message="This account was deleted, or your child has turned 13 and looks after it now."
        action={{ label: 'Back to Family', onPress: () => router.replace(routes.family) }}
      />
    </Page>
  );
}
