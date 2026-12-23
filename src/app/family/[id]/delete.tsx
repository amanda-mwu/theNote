import { useRouter } from 'expo-router';

import { ChildMissing } from '@/features/family/ChildMissing';
import { useChild } from '@/features/family/useChild';
import { DeleteFlow } from '@/features/settings/DataFlows';
import { Page, WaitingPage } from '@/features/settings/parts';
import { routes } from '@/ui/routes';

export default function ChildDeleteScreen() {
  const router = useRouter();
  const { loading, ref } = useChild();
  if (loading) return <WaitingPage title="Delete account" />;
  if (!ref) return <ChildMissing />;
  return (
    <Page title="Delete account" subtitle={ref.name}>
      <DeleteFlow child={ref} onDone={() => router.dismissTo(routes.family)} />
    </Page>
  );
}
