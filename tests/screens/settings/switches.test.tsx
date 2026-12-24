/** Every switch in the settings changes something a person can notice, all the way through the root layout. */
import { params } from '../letters/natives';

import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import * as Haptics from 'expo-haptics';
import { useState, type ReactElement } from 'react';
import { Appearance, AppState, Platform, Pressable, Text } from 'react-native';

import Paused from '@/app/(start)/paused';
import Permission from '@/app/(start)/permission';
import RootLayout from '@/app/_layout';
import PersonalizeScreen from '@/app/personalize';
import AccessibilityScreen from '@/app/settings/accessibility';
import AccountScreen from '@/app/settings/account';
import AppearanceScreen from '@/app/settings/appearance';
import PrivacyScreen from '@/app/settings/privacy';
import StampBookScreen from '@/app/stamps';
import Write from '@/app/write';
import type { StampId } from '@/domain/catalog';
import { SyncNotice } from '@/features/letters/status';
import { setAppForTests } from '@/state/app';
import { useTheme } from '@/ui/theme';
import { darkColors, lightColors } from '@/ui/theme/colors';

import { ANA, BEN, FakeServer, makeRuntime, tick } from '../../data/helpers';

jest.mock('react-native-safe-area-context', () => jest.requireActual<{ default: object }>('react-native-safe-area-context/jest/mock').default);
jest.mock('expo-font', () => ({ useFonts: () => [true, null] }));
jest.mock('expo-splash-screen', () => ({ preventAutoHideAsync: async () => true, hideAsync: async () => undefined }));
jest.mock('expo-status-bar', () => ({ StatusBar: () => null }));
jest.mock('expo-system-ui', () => ({ setBackgroundColorAsync: async () => undefined }));
jest.mock('expo-network', () => ({
  addNetworkStateListener: () => ({ remove: () => undefined }), getNetworkStateAsync: async () => ({ isConnected: true }),
}));
jest.mock('expo-haptics', () => ({
  impactAsync: jest.fn(async () => undefined), notificationAsync: jest.fn(async () => undefined),
  ImpactFeedbackStyle: { Light: 'light', Medium: 'medium' }, NotificationFeedbackType: { Success: 'success' },
}));
const mockKeychain = new Map<string, string>();
jest.mock('@/data/platform/keychain', () => ({
  keychain: {
    get: async (key: string) => mockKeychain.get(key) ?? null,
    set: async (key: string, value: string) => void mockKeychain.set(key, value),
    remove: async (key: string) => void mockKeychain.delete(key),
  },
}));

/** Stands where the navigator would show a screen. */
let mockScreen: ReactElement;
const mockStack = jest.fn((_: { screenOptions: { statusBarStyle?: string } }) => mockScreen);
Object.assign(jest.requireMock<object>('expo-router'), {
  Stack: Object.assign((props: Parameters<typeof mockStack>[0]) => mockStack(props), { Screen: () => null, Protected: () => null }),
  ThemeProvider: ({ children }: { children: ReactElement }) => children,
  DarkTheme: { colors: {} }, DefaultTheme: { colors: {} },
});

const PETAL = 'M6 0C10 3 11 8 6 14 1 8 2 3 6 0Z';
const settle = () => act(async () => tick(30));
const flip = async (title: string) => {
  await fireEvent.press(screen.getByRole('switch', { name: title }));
  await settle();
};
function Look() {
  const { colors, reducedMotion } = useTheme();
  return <Text testID="look">{`${colors.background} ${reducedMotion ? 'still' : 'moving'}`}</Text>;
}
/** A settings page, and after a tap the screen that should follow it. */
function Then({ first, next }: { first: ReactElement; next: ReactElement }) {
  const [gone, setGone] = useState(false);
  return gone ? next : <>{first}<Pressable accessibilityRole="button" accessibilityLabel="Go on" onPress={() => setGone(true)} /></>;
}
const goOn = () => fireEvent.press(screen.getByRole('button', { name: 'Go on' }));

async function open(element: ReactElement, prepare: (server: FakeServer) => void = () => undefined) {
  mockScreen = element;
  const t = makeRuntime();
  t.server.add(ANA);
  t.server.add(BEN);
  prepare(t.server);
  t.auth.user = { id: ANA, email: 'ana@example.test' };
  setAppForTests(t.runtime);
  await render(<RootLayout />);
  await settle();
  return t;
}
/** Stamps that the server says the person has. */
const stamps = (...ids: StampId[]) => (server: FakeServer) => {
  server.mailboxes.get(ANA)!.account.stamps.unlocked = ids.map((stamp) => ({ stamp, unlocked_at: '2026-12-02T00:00:00Z' }));
};
async function send() {
  await fireEvent.changeText(screen.getByLabelText('Your note'), 'Hello');
  for (const name of ['Choose an envelope', 'Seal and send', 'Send to Ben']) await fireEvent.press(screen.getByRole('button', { name }));
  expect(await screen.findByText('Tucked away for Ben.')).toBeOnTheScreen();
}
const petals = () => JSON.stringify(screen.toJSON()).split(PETAL).length - 1;

beforeEach(() => {
  params.to = BEN;
  mockKeychain.clear();
  jest.clearAllMocks();
});
afterEach(() => {
  for (const key of Object.keys(params)) delete params[key];
  setAppForTests(null);
});

it('Theme changes the colors of the app', async () => {
  await open(<><AppearanceScreen /><Look /></>);
  expect(screen.getByTestId('look')).toHaveTextContent(lightColors.background, { exact: false });
  await fireEvent.press(screen.getByRole('radio', { name: 'Dark' }));
  await settle();
  expect(screen.getByTestId('look')).toHaveTextContent(darkColors.background, { exact: false });
});

it('An iPhone is told of the chosen theme, for its keyboard and its clock', async () => {
  const platform = jest.replaceProperty(Platform, 'OS', 'ios');
  const told = jest.spyOn(Appearance, 'setColorScheme').mockImplementation(() => undefined);
  const clock = () => mockStack.mock.lastCall?.[0].screenOptions.statusBarStyle;
  try {
    await open(<AppearanceScreen />);
    expect([told.mock.lastCall, clock()]).toEqual([['auto'], 'dark']);
    for (const [name, scheme, style] of [['Dark', 'dark', 'light'], ['Light', 'light', 'dark']] as const) {
      await fireEvent.press(screen.getByRole('radio', { name }));
      await settle();
      expect([told.mock.lastCall, clock()]).toEqual([[scheme], style]);
    }
  } finally {
    platform.restore();
    told.mockRestore();
  }
});

it.each([
  ['Animations', <AppearanceScreen key="a" />],
  ['Reduce motion', <AccessibilityScreen key="b" />],
])('%s stops the motion', async (title, page) => {
  await open(<>{page}<Look /></>);
  expect(screen.getByTestId('look')).toHaveTextContent(/moving/);
  await flip(title);
  expect(screen.getByTestId('look')).toHaveTextContent(/still/);
});

it('Vibration decides whether the phone is felt', async () => {
  await open(<><AppearanceScreen /><PersonalizeScreen /></>);
  await fireEvent.press(screen.getByRole('radio', { name: 'Kraft' }));
  expect(Haptics.impactAsync).toHaveBeenCalledTimes(1);
  await flip('Vibration');
  await fireEvent.press(screen.getByRole('radio', { name: 'Classic' }));
  await settle();
  expect(Haptics.impactAsync).toHaveBeenCalledTimes(1);
});

describe('Celebrations', () => {
  it('on: petals around a new stamp', async () => {
    await open(<Write />);
    await send();
    expect(await screen.findByRole('image', { name: /New stamp/ })).toBeOnTheScreen();
    expect(petals()).toBeGreaterThan(0);
  });
  it('off: the stamp comes without them', async () => {
    await open(<Then first={<AppearanceScreen />} next={<Write />} />);
    await flip('Celebrations');
    await goOn();
    await send();
    expect(await screen.findByRole('image', { name: /New stamp/ })).toBeOnTheScreen();
    expect(petals()).toBe(0);
  });
});

it('Requests by Note ID is switched off at the server, and Privacy says so', async () => {
  const t = await open(<><AccountScreen /><PrivacyScreen /></>, (server) => {
    const { profile } = server.mailboxes.get(ANA)!.account;
    Object.assign(profile, { note_id: 'NOTE-7K3P9M', note_id_lookup: true });
    const plain = server.rpcFor;
    server.rpcFor = (user) => async (name, args = {}) => {
      if (name === 'set_note_id_lookup') profile.note_id_lookup = args.p_enabled as boolean;
      return plain(user)(name, args);
    };
  });
  expect(screen.getByText('Adults who have your Note ID can ask to connect.')).toBeOnTheScreen();
  await flip('Receive requests by Note ID');
  expect(t.server.calls.find((c) => c.name === 'set_note_id_lookup')?.args).toEqual({ p_enabled: false });
  await waitFor(() => expect(screen.getByText('Requests by Note ID are off, so only an invitation works.')).toBeOnTheScreen());
});

it('Personalize is how the next letter starts, and how it arrives', async () => {
  const t = await open(<Then first={<PersonalizeScreen />} next={<Write />} />, stamps('heart', 'moon'));
  for (const name of ['Midnight', 'Kraft', 'Moon', 'Star']) await fireEvent.press(screen.getByRole('radio', { name }));
  await settle();
  await goOn();
  await settle();
  expect(screen.getByRole('radio', { name: 'Midnight' })).toBeChecked();
  await send();
  expect(t.server.calls.find((c) => c.name === 'send_letter')?.args).toMatchObject({
    p_stationery: 'midnight', p_envelope: 'kraft', p_stamp: 'moon', p_seal: 'star',
  });
});

it('a stamp tapped in the stamp book goes on the next letter', async () => {
  const t = await open(<Then first={<StampBookScreen />} next={<Write />} />, stamps('heart', 'crane'));
  await fireEvent.press(screen.getByRole('radio', { name: 'Paper Crane' }));
  await settle();
  expect(screen.getByRole('radio', { name: 'Paper Crane' })).toBeChecked();
  await goOn();
  await settle();
  await send();
  expect(t.server.calls.find((c) => c.name === 'send_letter')?.args).toMatchObject({ p_stamp: 'crane' });
});

describe('a version that is too old', () => {
  const TITLE = 'Time for a newer version';
  it('leaves the letters readable, and says why nothing new comes', async () => {
    const t = await open(<><Look /><SyncNotice /></>);
    expect(screen.queryByText(TITLE)).toBeNull();
    t.server.minVersion = '99.0.0';
    await act(async () => t.runtime.refresh());
    await settle();
    expect(screen.getByText(TITLE)).toBeOnTheScreen();
    expect(screen.getByTestId('look')).toBeOnTheScreen();
  });
  it.each([['suspended', <Paused key="p" />], ['consent_required', <Permission key="c" />]])('still lets someone who is %s appeal and delete', async (state, element) => {
    const appeals: unknown[] = [];
    await open(element, (server) => {
      server.minVersion = '99.0.0';
      server.mailboxes.get(ANA)!.state = state;
      const plain = server.rpcFor;
      server.rpcFor = (user) => async (name, args) => {
        if (name === 'submit_appeal') appeals.push(args);
        return name === 'submit_appeal' ? null : plain(user)(name, args);
      };
    });
    expect(screen.getByText(TITLE)).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Delete my account' })).toBeOnTheScreen();
    const mistake = screen.queryByRole('button', { name: 'I think this is a mistake' });
    if (mistake) await fireEvent.press(mistake);
    await fireEvent.changeText(screen.getByLabelText('Your message'), 'Please look again');
    await fireEvent.press(screen.getByRole('button', { name: 'Send' }));
    expect(await screen.findByText('Thank you')).toBeOnTheScreen();
    expect(appeals).toHaveLength(1);
  });
  it('takes the place of every screen before there is an account', async () => {
    await open(<Look />, (server) => {
      server.minVersion = '99.0.0';
      server.mailboxes.get(ANA)!.state = 'needs_profile';
    });
    expect(screen.getByText(TITLE)).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Check again' })).toBeOnTheScreen();
    expect(screen.queryByTestId('look')).toBeNull();
  });
});

it('covers the words while the app is not in front', async () => {
  const listeners = new Set<(state: string) => void>();
  const spy = jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, listener) => {
    listeners.add(listener as (state: string) => void);
    return { remove: () => void listeners.delete(listener as (state: string) => void) } as ReturnType<typeof AppState.addEventListener>;
  });
  const say = (state: string) => act(async () => listeners.forEach((listener) => listener(state)));
  await open(<Look />);
  for (const state of ['inactive', 'background']) {
    await say(state);
    expect(screen.getByTestId('privacy-cover')).toBeOnTheScreen();
    await say('active');
    expect(screen.queryByTestId('privacy-cover')).toBeNull();
  }
  spy.mockRestore();
});
