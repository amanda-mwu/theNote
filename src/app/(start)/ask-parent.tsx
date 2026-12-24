import { useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { Illustration } from '@/art';
import { Points } from '@/features/settings/parts';
import { setStartFlow } from '@/features/start/flow';
import { Button, Header, Screen, Text } from '@/ui/components';
import { routes } from '@/ui/routes';
import { useBack } from '@/features/start/useBack';

export default function AskParent() {
  const router = useRouter();
  const enrolled = () => {
    // The server only accepts the address if a guardian entered it before.
    setStartFlow({ purpose: 'signUp' });
    router.push(routes.email);
  };
  return (
    <Screen
      header={<Header onBack={useBack()} />}
      footer={<Button label="My parent has set this up" onPress={enrolled} />}
    >
      <View style={styles.art}><Illustration id="guardian" width={220} /></View>
      <Text variant="title" align="center">Ask a parent or guardian</Text>
      <Text tone="muted" align="center">At 12, a grown-up who looks after you sets up The Note with you.</Text>
      <Points
        items={[
          { icon: 'family', text: 'They make their own account and open “Family” in the settings.' },
          { icon: 'shield', text: 'They read how it works, give permission and enter your email address.' },
          { icon: 'envelopeOpen', text: 'Then you come back here and continue with that address.' },
        ]}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({ art: { alignItems: 'center' } });
