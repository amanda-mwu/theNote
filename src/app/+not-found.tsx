import { useBack } from '@/features/start/useBack';
import { EmptyState, Header, Screen } from '@/ui/components';

/** A link that leads nowhere, for example from an older version. */
export default function NotFound() {
  const back = useBack();
  return (
    <Screen centered header={<Header onBack={back} />}>
      <EmptyState illustration="mailbox" title="Nothing here" message="This link doesn’t lead anywhere in the app." action={{ label: 'Go back', onPress: back }} />
    </Screen>
  );
}
