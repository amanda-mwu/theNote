import { Stack } from 'expo-router';

import { useSession } from '@/data';
import { useSettledState } from '@/features/start/flow';
import { useTheme } from '@/ui/theme';

/** Signed out, everyone starts here. In every other state only one of the screens exists. */
export const unstable_settings = { anchor: 'welcome' };

/** Everything before the app itself. The state of the session decides which of these can be open. */
export default function StartLayout() {
  const { colors, reducedMotion } = useTheme();
  const state = useSettledState();
  const { needsTerms } = useSession();
  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: colors.background },
        animation: reducedMotion ? 'fade' : 'default',
      }}
    >
      <Stack.Protected guard={state === 'signedOut'}>
        <Stack.Screen name="welcome" />
        <Stack.Screen name="age" />
        <Stack.Screen name="too-young" />
        <Stack.Screen name="ask-parent" />
        <Stack.Screen name="email" />
        <Stack.Screen name="code" />
        <Stack.Screen name="recover" />
      </Stack.Protected>
      <Stack.Protected guard={state === 'needsProfile' || state === 'childEnrolled'}>
        <Stack.Screen name="profile" />
      </Stack.Protected>
      <Stack.Protected guard={state === 'consentRequired'}>
        <Stack.Screen name="permission" />
      </Stack.Protected>
      <Stack.Protected guard={state === 'suspended'}>
        <Stack.Screen name="paused" />
      </Stack.Protected>
      <Stack.Protected guard={state === 'ready' && needsTerms}>
        <Stack.Screen name="terms" />
      </Stack.Protected>
      <Stack.Protected guard={state === 'ready' && !needsTerms}>
        <Stack.Screen name="first-steps" />
      </Stack.Protected>
    </Stack>
  );
}
