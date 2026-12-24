/** Account, blocked people, help, and where the rows of the settings lead. */
import { router } from '../letters/natives';

import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import * as Clipboard from 'expo-clipboard';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { Linking, Share } from 'react-native';

import HelpScreen from '@/app/help';
import AccountScreen from '@/app/settings/account';
import BlockedScreen from '@/app/settings/blocked';
import SettingsScreen from '@/app/settings/index';
import PrivacyScreen from '@/app/settings/privacy';
import { config } from '@/data';
import { ERROR_TEXT } from '@/domain/errors';
import { QUESTIONS } from '@/features/help/questions';
import { setAppForTests } from '@/state/app';

import { ANA, BEN, makeAccount } from '../../data/helpers';
import { press, show } from '../people/render';
import { said } from '../start/render';

jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn(async () => true) }));
const navigate = jest.fn();
Object.assign(router, { navigate });

beforeEach(() => jest.clearAllMocks());
afterEach(() => setAppForTests(null));

describe('Account', () => {
  const ID = 'NOTE-7K3P9M';
  const NEW_ID = 'NOTE-4H8RXW';
  /** The server remembers what was changed. */
  async function open() {
    const profile = { ...makeAccount(ANA).profile, note_id: ID, note_id_lookup: true };
    const remember = (change: (args: never) => Partial<typeof profile>) => (args: never) => void Object.assign(profile, change(args));
    const t = await show(<AccountScreen />, {
      account: { profile },
      replies: {
        update_profile: remember((a: { p_display_name: string; p_avatar: 'owl' }) => ({ display_name: a.p_display_name, avatar: a.p_avatar })),
        rotate_note_id: remember(() => ({ note_id: NEW_ID })),
      },
    });
    return (name: string) => t.server.calls.filter((c) => c.name === name).map((c) => c.args);
  }

  it('saves name and picture, and offers it only when something changed', async () => {
    const sent = await open();
    expect(screen.queryByRole('button', { name: 'Save changes' })).toBeNull();
    await fireEvent.changeText(screen.getByLabelText('Name'), '  Ana Lou ');
    await fireEvent.press(screen.getByRole('radio', { name: /owl/i }));
    await press('Save changes');
    expect(await screen.findByText('Saved.')).toBeOnTheScreen();
    expect(sent('update_profile')).toEqual([{ p_display_name: 'Ana Lou', p_avatar: 'owl' }]);
    expect(screen.getByLabelText('Name').props.value).toBe('Ana Lou');
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Save changes' })).toBeNull());
  });

  it('does not save an empty name', async () => {
    const sent = await open();
    await fireEvent.changeText(screen.getByLabelText('Name'), ' ');
    expect(screen.getByText('Please enter a name.')).toBeOnTheScreen();
    await press('Save changes');
    expect(sent('update_profile')).toEqual([]);
  });

  it('copies and shares the Note ID', async () => {
    await open();
    const share = jest.spyOn(Share, 'share').mockResolvedValue({ action: 'sharedAction', activityType: undefined });
    await press('Copy Note ID');
    expect(Clipboard.setStringAsync).toHaveBeenCalledWith(ID);
    expect(screen.getByText('Note ID copied.')).toBeOnTheScreen();
    await press('Share Note ID');
    expect(share.mock.calls[0]![0]).toEqual({ message: expect.stringContaining(ID) });
    share.mockRestore();
  });

  it('replaces the Note ID only after asking, and shows the new one', async () => {
    const sent = await open();
    await press('Get a new Note ID');
    expect(screen.getByText(`${ID} stops working at once. People you’re connected with stay connected.`)).toBeOnTheScreen();
    expect(sent('rotate_note_id')).toHaveLength(0);
    await press('Get a new one');
    expect(await screen.findByText(NEW_ID)).toBeOnTheScreen();
    expect(screen.queryByText(ID)).toBeNull();
    expect(sent('rotate_note_id')).toHaveLength(1);
  });
});

describe('blocked people', () => {
  const blocked = [{ user_id: BEN, display_name: 'Ben', avatar: 'fox' as const, blocked_at: '2026-12-10T10:00:00Z' }];

  it('are unblocked after a question', async () => {
    const list = [...blocked];
    const t = await show(<BlockedScreen />, { account: { blocked: list }, replies: { unblock_user: () => void list.splice(0) } });
    await press(/^Ben/);
    expect(screen.getByText('Unblock Ben?')).toBeOnTheScreen();
    expect(t.server.count('unblock_user')).toBe(0);
    await press('Unblock');
    expect(await screen.findByText('Nobody is blocked')).toBeOnTheScreen();
    expect(screen.getByText('Ben is unblocked.')).toBeOnTheScreen();
    expect(t.server.calls.find((c) => c.name === 'unblock_user')?.args).toEqual({ p_user_id: BEN });
  });

  it('stay blocked when the server cannot be reached', async () => {
    const t = await show(<BlockedScreen />, { account: { blocked } });
    await press(/^Ben/);
    t.server.failNext('unblock_user', 'offline');
    await press('Unblock');
    expect(await screen.findByText(ERROR_TEXT.offline)).toBeOnTheScreen();
    expect(screen.queryByText('Ben is unblocked.')).toBeNull();
  });
});

it('signing out waits until the second half of a double tap is over, then takes the page away', async () => {
  const t = await show(<SettingsScreen />);
  await press('Sign out');
  let left = 0;
  const leave = t.runtime.leave.bind(t.runtime);
  jest.spyOn(t.runtime, 'leave').mockImplementation(() => {
    left = performance.now();
    return leave();
  });
  const tapped = performance.now();
  await fireEvent.press(screen.getAllByRole('button', { name: 'Sign out' }).at(-1)!); // the one in the dialog
  await waitFor(() => expect(t.runtime.store.getState().session.state).toBe('signedOut'));
  expect(left - tapped).toBeGreaterThan(290);
});

describe('every row leads to a page that exists', () => {
  const APP = join(__dirname, '../../../src/app');
  const exists = (href: string) => ['', '(tabs)', '(start)'].some((group) =>
    [`${href}.tsx`, `${href}/index.tsx`].some((file) => existsSync(join(APP, group, file))));
  const walk = async () => {
    const rows = screen.getAllByRole('button').map((b) => String(b.props.accessibilityLabel)).filter((name) => !/^(Back|Sign out)/.test(name));
    const led: Record<string, string> = {};
    for (const name of rows) {
      router.push.mockClear();
      navigate.mockClear();
      await press(name);
      led[name.split(',')[0]!] = String([...router.push.mock.calls, ...navigate.mock.calls][0]?.[0]);
    }
    return led;
  };

  it('Settings', async () => {
    await show(<SettingsScreen />);
    const led = await walk();
    expect(Object.keys(led).length).toBeGreaterThanOrEqual(10);
    expect(Object.entries(led).filter(([, href]) => !exists(href))).toEqual([]);
    expect(new Set(Object.values(led)).size).toBe(Object.keys(led).length);
    expect(led).toMatchObject({ Me: '/settings/account', Personalize: '/personalize', 'Stamp book': '/stamps', 'Help and contact': '/help' });
  });

  it('Privacy, also to the open invitations', async () => {
    const invitation = { id: 'inv-1', created_at: '2026-12-20T10:00:00Z', expires_at: '2026-12-27T10:00:00Z' };
    await show(<PrivacyScreen />, { account: { invitations: [invitation] as never } });
    expect(screen.getByRole('button', { name: 'Open invitations, 1' })).toBeOnTheScreen();
    const led = await walk();
    expect(Object.entries(led).filter(([, href]) => !exists(href))).toEqual([]);
    expect(led).toMatchObject({ 'Open invitations': '/people', 'Blocked people': '/settings/blocked', 'Delete account': '/settings/delete' });
  });
});

describe('Help', () => {
  const address = config.supportEmail;
  const setAddress = (supportEmail: string) => Object.assign(config as object, { supportEmail });
  afterEach(() => setAddress(address));

  it('opens and closes the answer to every question', async () => {
    await show(<HelpScreen />);
    for (const { q, a } of QUESTIONS.flatMap((group) => group.items)) {
      expect(screen.queryByText(a)).toBeNull();
      await press(q);
      expect(screen.getByText(a)).toBeOnTheScreen();
      expect(screen.getByRole('button', { name: q })).toBeExpanded();
      await press(q);
      expect(screen.queryByText(a)).toBeNull();
    }
  });

  it('offers to write to us only when there is an address', async () => {
    setAddress('');
    await show(<HelpScreen />);
    expect(screen.getByText('This test build has no contact address.')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: /Write to us|isn’t working/ })).toBeNull();
    await act(async () => screen.unmount());

    setAddress('help@example.test');
    const mail = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    await show(<HelpScreen />);
    await press(/^Write to us/);
    await press(/^Something isn’t working/);
    expect(mail.mock.calls.map(([url]) => url)).toEqual([
      expect.stringMatching(/^mailto:help@example\.test\?subject=A%20question/),
      expect.stringMatching(/^mailto:help@example\.test\?subject=A%20problem.*App%20version/),
    ]);
    mail.mockRejectedValueOnce(new Error('no email app'));
    await press(/^Write to us/);
    expect(await screen.findByText(/We copied our address/)).toBeOnTheScreen();
    expect(Clipboard.setStringAsync).toHaveBeenCalledWith('help@example.test');
    expect(said()).toMatch(/The Note, version/);
    mail.mockRestore();
  });
});
