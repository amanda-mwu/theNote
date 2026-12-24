import { act, fireEvent, screen } from '@testing-library/react-native';
import { router, type Href } from 'expo-router';
import { renderRouter } from 'expo-router/testing-library';
import { Text } from 'react-native';
import { create } from 'zustand';

import StartLayout from '@/app/(start)/_layout';
import NotFound from '@/app/+not-found';
import RootLayout from '@/app/_layout';
import { setStartFlow } from '@/features/start/flow';
import { useBack } from '@/features/start/useBack';

interface Shown { state: string; needsTerms: boolean; error: null; updateNeeded: boolean }
const mockSession = create<Shown>(() => ({ state: 'signedOut', needsTerms: false, error: null, updateNeeded: false }));

jest.mock('@/data', () => ({
  ...jest.requireActual<object>('@/data'),
  useSession: () => mockSession(),
  useAppStart: () => undefined,
  usePreferences: () => ({}),
  CaptchaGate: ({ children }: { children: unknown }) => children,
}));
jest.mock('@/features/people/pendingInvite', () => ({ useKeepInvite: () => undefined, usePendingInvite: () => null }));
jest.mock('react-native-safe-area-context', () => jest.requireActual<{ default: object }>('react-native-safe-area-context/jest/mock').default);
jest.mock('expo-font', () => ({ ...jest.requireActual<object>('expo-font'), useFonts: () => [true, null] }));

const page = (name: string) => function Page() {
  return <Text>{`page ${name}`}</Text>;
};
/** Help and invitations open for everyone, also with nothing behind them. */
const pageWithBack = (name: string) => function Page() {
  const back = useBack();
  return <Text onPress={back}>{`page ${name}`}</Text>;
};
/** The real layouts, which decide what opens, and a stand-in for every page. */
const pages = {
  _layout: RootLayout, '(start)/_layout': StartLayout,
  ...Object.fromEntries(
    ['(tabs)/index', 'help', 'invite/[code]', 'settings/index', 'add-person', '(start)/welcome', '(start)/code', '(start)/profile', '(start)/permission',
      '(start)/paused', '(start)/first-steps', '(start)/terms'].map((name) => [name, page(name)]),
  ),
  help: pageWithBack('help'), 'invite/[code]': pageWithBack('invite/[code]'), '+not-found': NotFound,
};
const become = (next: Partial<Shown>) => act(async () => mockSession.setState(next));
const only = (name: string) => expect(screen.getByText(/^page /).props.children).toBe(`page ${name}`);

beforeEach(() => {
  mockSession.setState({ state: 'signedOut', needsTerms: false });
  setStartFlow({ welcoming: false, next: null });
});

describe('after the code from the email', () => {
  it.each([
    ['ready', '(tabs)/index'], ['suspended', '(start)/paused'], ['consentRequired', '(start)/permission'], ['needsProfile', '(start)/profile'],
  ])('%s opens its own page', async (state, name) => {
    await renderRouter(pages, { initialUrl: '/code' });
    await become({ state: 'loading' });
    only('(start)/code');
    await become({ state });
    only(name);
  });

  it('new terms come first, then the app', async () => {
    await renderRouter(pages, { initialUrl: '/code' });
    await become({ state: 'loading' });
    // The account arrives a moment after the session.
    await become({ state: 'ready' });
    await become({ needsTerms: true });
    only('(start)/terms');
    await become({ needsTerms: false });
    only('(tabs)/index');
  });
  it('a new person gets the first steps, then the app', async () => {
    setStartFlow({ welcoming: true });
    await renderRouter(pages, { initialUrl: '/code' });
    await become({ state: 'loading' });
    await become({ state: 'ready' });
    only('(start)/first-steps');
    await act(async () => setStartFlow({ welcoming: false }));
    only('(tabs)/index');
  });
});

it('new terms also come first when the app is opened again, or changes under an open page', async () => {
  mockSession.setState({ state: 'ready', needsTerms: true });
  await renderRouter(pages, { initialUrl: '/' });
  only('(start)/terms');
  await become({ needsTerms: false });
  only('(tabs)/index');
  await become({ needsTerms: true });
  only('(start)/terms');
});

describe.each([['help', '/help'], ['invite/[code]', '/invite/abc']])('back from %s with nothing behind it', (name, url) => {
  it.each([
    ['ready', false, false, '(tabs)/index'], ['ready', true, false, '(start)/terms'], ['ready', false, true, '(start)/first-steps'],
    ['signedOut', false, false, '(start)/welcome'], ['needsProfile', false, false, '(start)/profile'], ['childEnrolled', false, false, '(start)/profile'],
    ['consentRequired', false, false, '(start)/permission'], ['suspended', false, false, '(start)/paused'],
  ])('%s, new terms %s, first steps %s: leads to %s', async (state, needsTerms, welcoming, page) => {
    mockSession.setState({ state, needsTerms });
    setStartFlow({ welcoming });
    await renderRouter(pages, { initialUrl: url });
    only(name);
    await fireEvent.press(screen.getByText(`page ${name}`));
    only(page);
  });
  it('new terms that arrive meanwhile can be reached', async () => {
    mockSession.setState({ state: 'ready', needsTerms: false });
    await renderRouter(pages, { initialUrl: '/' });
    await act(async () => router.push(url as Href));
    await become({ needsTerms: true });
    if (screen.queryByText(`page ${name}`)) await fireEvent.press(screen.getByText(`page ${name}`));
    only('(start)/terms');
  });
});

it('a link that leads nowhere says so in our words and leads back', async () => {
  for (const [state, page] of [['signedOut', '(start)/welcome'], ['ready', '(tabs)/index']] as const) {
    mockSession.setState({ state });
    const { unmount } = await renderRouter(pages, { initialUrl: '/from/an/older/version' });
    expect(screen.getByText('This link doesn’t lead anywhere in the app.')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Go back' }));
    only(page);
    await unmount();
  }
});
