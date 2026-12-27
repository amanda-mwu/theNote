import {
  DarkTheme, DefaultTheme, Stack, ThemeProvider as NavigationTheme, useRouter, type ErrorBoundaryProps,
} from 'expo-router';
import { useFonts } from 'expo-font';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import * as SystemUI from 'expo-system-ui';
import { useEffect, useMemo } from 'react';
import { Appearance, Platform } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { CaptchaGate, useAppStart, usePreferences, useSession } from '@/data';
import { useKeepInvite, usePendingInvite } from '@/features/people/pendingInvite';
import { setStartFlow, useSettledState, useStartFlow } from '@/features/start/flow';
import { Opening } from '@/features/start/Opening';
import { removeSharedFiles } from '@/features/settings/shareExport';
import { updateBlocks, UpdateNeeded } from '@/features/start/UpdateNeeded';
import { ErrorState, PrivacyCover, Screen, ToastProvider } from '@/ui/components';
import { routes } from '@/ui/routes';
import { fontMap, ThemeProvider, useTheme } from '@/ui/theme';

SplashScreen.preventAutoHideAsync().catch(() => undefined);

export default function RootLayout() {
  useAppStart();
  useKeepInvite();
  useEffect(removeSharedFiles, []);
  const preferences = usePreferences();
  const mode = preferences?.theme ?? 'system';
  // An iPhone draws the keyboard and the clock above the app in the phone's own look unless it is told of another one.
  useEffect(() => {
    if (Platform.OS === 'ios') Appearance.setColorScheme(mode === 'system' ? 'auto' : mode);
  }, [mode]);
  // If the fonts cannot be read the system font is used; the app must open anyway.
  const [loaded, fontError] = useFonts(fontMap);
  const ready = loaded || fontError !== null;
  useEffect(() => {
    if (ready) SplashScreen.hideAsync().catch(() => undefined);
  }, [ready]);
  if (!ready) return null;
  return (
    <SafeAreaProvider>
      <ThemeProvider mode={mode} reducedMotion={preferences?.animations === false}>
        <ToastProvider bottomOffset={64}>
          <CaptchaGate>
            <Navigation />
          </CaptchaGate>
        </ToastProvider>
        <PrivacyCover />
      </ThemeProvider>
    </SafeAreaProvider>
  );
}

/** Screens that need an open account. A route that is not listed here is reachable by anyone. */
const ACCOUNT_SCREENS = [
  '(tabs)', 'letter/[id]', 'answer/[id]', 'practice', 'drafts', 'sent', 'person/[id]', 'just-for-you/[id]', 'add-person', 'personalize',
  'report', 'settings/index', 'settings/account', 'settings/devices', 'settings/appearance', 'settings/notifications',
  'settings/accessibility', 'settings/privacy', 'settings/blocked', 'settings/export', 'settings/delete', 'settings/reports',
  'settings/email', 'settings/recovery-code', 'mailbox',
  'family/index', 'family/start', 'family/[id]/index', 'family/[id]/export', 'family/[id]/delete',
];

function Navigation() {
  const { colors, isDark, reducedMotion } = useTheme();
  const { state, needsTerms, error, updateNeeded } = useSession();
  const welcoming = useStartFlow((s) => s.welcoming);

  const settled = useSettledState();

  const theme = useMemo(() => {
    const base = isDark ? DarkTheme : DefaultTheme;
    const { background, ink: text, border, primary } = colors;
    return { ...base, colors: { ...base.colors, background, card: background, text, border, primary } };
  }, [isDark, colors]);
  useEffect(() => {
    SystemUI.setBackgroundColorAsync(colors.background).catch(() => undefined);
  }, [colors.background]);

  const open = settled === 'ready' && !needsTerms && !welcoming;
  useNextScreen(open && state === 'ready');

  const bar = <StatusBar style={isDark ? 'light' : 'dark'} />;
  if (!settled || (state === 'loading' && error)) return <>{bar}<Opening /></>;
  if (updateNeeded && updateBlocks(settled)) return <>{bar}<UpdateNeeded /></>;
  return (
    <NavigationTheme value={theme}>
      {bar}
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: colors.background },
          animation: reducedMotion ? 'fade' : 'default',
          // On an iPhone the screens decide about the clock and pass over <StatusBar>.
          ...(Platform.OS === 'ios' && { statusBarStyle: isDark ? 'light' : 'dark' }),
        }}
      >
        <Stack.Protected guard={open}>
          {ACCOUNT_SCREENS.map((name) => <Stack.Screen key={name} name={name} />)}
          <Stack.Screen name="write" options={{ animation: reducedMotion ? 'fade' : 'slide_from_bottom' }} />
        </Stack.Protected>
        {/* One group, because the router may go to any page that is allowed, for example to help. */}
        <Stack.Protected guard={!open}>
          <Stack.Screen name="(start)" />
        </Stack.Protected>
        <Stack.Screen name="invite/[code]" />
        <Stack.Screen name="help" />
      </Stack>
    </NavigationTheme>
  );
}

/** Once the account is open: what was chosen in the first steps, or an invitation from before signing in. */
function useNextScreen(open: boolean) {
  const router = useRouter();
  const invitation = usePendingInvite();
  const next = useStartFlow((s) => s.next);
  useEffect(() => {
    if (!open) return;
    if (next) {
      setStartFlow({ next: null });
      router.push(next);
    } else if (invitation) router.push(routes.invite(invitation));
  }, [open, next, invitation, router]);
}

/** The last resort. It stands outside the providers above, so it brings its own. */
export function ErrorBoundary({ retry }: ErrorBoundaryProps) {
  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <Screen centered>
          <ErrorState message="Something went wrong on this screen. Your letters are safe." onRetry={() => void retry()} />
        </Screen>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}
