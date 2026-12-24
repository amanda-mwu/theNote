/** A link can name any page. None of the app's own may open before the account is ready, not even for a moment. */
import { act, screen } from '@testing-library/react-native';
import { router, Slot, type Href } from 'expo-router';
import { renderRouter } from 'expo-router/testing-library';
import { readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { Text } from 'react-native';
import { create } from 'zustand';

import StartLayout from '@/app/(start)/_layout';
import RootLayout from '@/app/_layout';
import { setStartFlow } from '@/features/start/flow';

const mockSession = create(() => ({ state: 'signedOut', needsTerms: false, error: null, updateNeeded: false }));
jest.mock('@/data', () => ({
  ...jest.requireActual<object>('@/data'),
  useSession: () => mockSession(), useAppStart: () => undefined, usePreferences: () => ({}),
  CaptchaGate: ({ children }: { children: unknown }) => children,
}));
jest.mock('@/features/people/pendingInvite', () => ({ useKeepInvite: () => undefined, usePendingInvite: () => null }));
jest.mock('react-native-safe-area-context', () => jest.requireActual<{ default: object }>('react-native-safe-area-context/jest/mock').default);
jest.mock('expo-font', () => ({ ...jest.requireActual<object>('expo-font'), useFonts: () => [true, null] }));

// Read from the folder, so that a page nobody thought of is found too.
const app = join(__dirname, '..', '..', '..', 'src', 'app');
const names = readdirSync(app, { recursive: true, withFileTypes: true })
  .filter((e) => e.isFile() && e.name.endsWith('.tsx') && e.name !== '_layout.tsx')
  .map((e) => relative(app, join(e.parentPath, e.name)).replaceAll('\\', '/').replace(/\.tsx$/, ''));
const page = (name: string) => function Page() { return <Text>{`page ${name}`}</Text>; };
const pages = {
  _layout: RootLayout, '(start)/_layout': StartLayout, '(tabs)/_layout': () => <Slot />,
  ...Object.fromEntries(names.map((name) => [name, page(name)])),
};
/** Open to everyone: the way in, help, an invitation and the page for a link that leads nowhere. */
const own = names.filter((name) => !name.startsWith('(start)/') && !['help', 'invite/[code]', '+not-found'].includes(name));
const link = (name: string) =>
  `/${name.replace(/\([a-z]+\)\//, '').replace(/(^|\/)index$/, '').replace('[id]', '11111111-1111-4111-8111-111111111111')}` as Href;
const open = () => screen.queryAllByText(/^page /, { includeHiddenElements: true })
  .map((text) => String(text.props.children).slice(5)).filter((name) => own.includes(name));
const become = (state: string) => {
  setStartFlow({ welcoming: state === 'first steps', next: null });
  mockSession.setState({ state: state === 'terms' || state === 'first steps' ? 'ready' : state, needsTerms: state === 'terms' });
};
const follow = (name: string, way: 'push' | 'navigate' | 'replace') => act(async () => router[way](link(name)));

it('every page opens for an account that is ready', async () => {
  expect(own.length).toBeGreaterThan(30);
  become('ready');
  await renderRouter(pages, { initialUrl: '/help' });
  for (const name of own) {
    await follow(name, 'replace');
    expect(open()).toContain(name);
  }
});

describe.each(['signedOut', 'terms', 'suspended', 'consentRequired', 'needsProfile', 'childEnrolled', 'first steps'])('%s', (state) => {
  it('no link opens a page of the app', async () => {
    become(state);
    await renderRouter(pages, { initialUrl: '/help' });
    for (const name of own) {
      for (const way of ['push', 'navigate', 'replace'] as const) {
        await follow(name, way);
        expect(open()).toEqual([]);
      }
    }
  });
  it.each(['settings/account', 'letter/[id]', 'drafts'])('neither does starting with a link to %s', async (name) => {
    become(state);
    await renderRouter(pages, { initialUrl: String(link(name)) });
    expect(open()).toEqual([]);
  });
  it('an open page goes away', async () => {
    become('ready');
    await renderRouter(pages, { initialUrl: '/settings/account' });
    expect(open()).toContain('settings/account');
    await act(async () => become(state));
    expect(open()).toEqual([]);
  });
});
