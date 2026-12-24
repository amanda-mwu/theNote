import { useRouter } from 'expo-router';

import { EmptyState, Header, Screen } from '@/ui/components';
import { routes } from '@/ui/routes';
import { useBack } from '@/features/start/useBack';

export default function TooYoung() {
  const router = useRouter();
  return (
    <Screen header={<Header onBack={useBack()} />} centered>
      <EmptyState
        illustration="ownTime"
        title="Not quite yet"
        message="The Note is for people aged 12 and older, so we can’t make an account for you now. Your answer stays on this device. We didn’t send it or save anything else about you."
        secondaryAction={{ label: 'How The Note works', onPress: () => router.push(routes.help) }}
      />
    </Screen>
  );
}
