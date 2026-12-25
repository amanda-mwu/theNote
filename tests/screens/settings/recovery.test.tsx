/** Making a recovery code, the only time it is shown, and the news on Notes that one was made. */
import { left, router, swipeBack } from '../people/natives';

import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import * as Clipboard from 'expo-clipboard';

import AccountScreen from '@/app/settings/account';
import RecoveryCodeScreen from '@/app/settings/recovery-code';
import { config } from '@/data/config';
import { AppError, ERROR_TEXT } from '@/domain/errors';
import { formatDay } from '@/features/recovery/code';
import { WaitingCode } from '@/features/recovery/WaitingCode';
import { removeSharedFiles, shareRecoveryCode } from '@/features/settings/shareExport';
import { setAppForTests } from '@/state/app';

import { press, show } from '../people/render';
import { said } from '../start/render';

const mockKeychain = new Map<string, string>();
jest.mock('@/data/platform/keychain', () => ({
  keychain: {
    get: async (key: string) => mockKeychain.get(key) ?? null,
    set: async (key: string, value: string) => void mockKeychain.set(key, value),
    remove: async (key: string) => void mockKeychain.delete(key),
  },
}));
jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn(async () => true) }));
jest.mock('@/features/settings/shareExport', () => ({ removeSharedFiles: jest.fn(), shareRecoveryCode: jest.fn(async () => undefined), shareExport: jest.fn() }));

const CODE = 'ABCDEFGHJKMNPQRSTVWXYZ23';
const WAITING = { id: 'one', made_on: '2026-12-23', works_from: new Date(Date.now() + 5 * 86_400_000).toISOString() };
const NOTHING = { working: null, waiting: null };
const WORKING = { working: { made_on: '2026-11-02' }, waiting: null };
const made = { create_recovery_code: { code: CODE, ...WAITING } };
const day = formatDay(WAITING.works_from);

beforeEach(() => {
  jest.clearAllMocks();
  mockKeychain.clear();
});
afterEach(() => setAppForTests(null));

const visit = (status: object, replies: Record<string, unknown> = {}, options: object = {}) =>
  show(<RecoveryCodeScreen />, { replies: { recovery_code_status: status, ...made, ...replies }, ...options });
async function confirm() {
  await press('Email me a code');
  await fireEvent.changeText(await screen.findByLabelText('Code from the email, 8 digits'), '12345678');
  await press('Make my recovery code');
}
async function toTheCode() {
  const t = await visit(NOTHING);
  await confirm();
  await screen.findByText('Your recovery code');
  return t;
}

describe('making a recovery code', () => {
  it('says what it is for, that it is shown once, what it can do and when it starts, before anything is mailed', async () => {
    const t = await visit(NOTHING);
    for (const words of [/lose your email address/, /see it once/, /take over your account and read your letters/, /not in the mailbox/, /after 7 days/]) {
      expect(screen.getByText(words)).toBeOnTheScreen();
    }
    expect(t.auth.requests).toEqual([]);
    expect(screen.queryByRole('button', { name: 'Remove my recovery code' })).toBeNull();
  });
  it('shows it once, in groups, and spells it out for screen readers', async () => {
    await toTheCode();
    expect(screen.getByText('ABCD EFGH\nJKMN PQRS\nTVWX YZ23')).toBeOnTheScreen();
    expect(screen.getByLabelText('A B C D, E F G H, J K M N, P Q R S, T V W X, Y Z 2 3')).toBeOnTheScreen();
    expect(said()).toContain(`It works from ${day}.`);
  });
  it('marks the copy as a secret, keeps it on this device and lets it end', async () => {
    await toTheCode();
    await press('Copy code');
    expect(await screen.findByText('Copied. Now put it somewhere safe.')).toBeOnTheScreen();
    const [text, options] = jest.mocked(Clipboard.setStringAsync).mock.calls[0]!;
    expect(text).toBe('ABCD-EFGH-JKMN-PQRS-TVWX-YZ23');
    expect(options).toMatchObject({ android: { isSensitive: true }, ios: { localOnly: true } });
    const minutes = (options!.ios!.expiresAt!.getTime() - Date.now()) / 60_000;
    expect(minutes).toBeGreaterThan(5);
    expect(minutes).toBeLessThanOrEqual(10);
  });
  it('gives the file away and removes it from the app when the page closes', async () => {
    await toTheCode();
    await press('Save as a file');
    expect(shareRecoveryCode).toHaveBeenCalledWith(expect.stringContaining('ABCD-EFGH-JKMN-PQRS-TVWX-YZ23'));
    jest.mocked(removeSharedFiles).mockClear();
    await screen.unmount();
    expect(removeSharedFiles).toHaveBeenCalled();
  });
  it.each([['the button in the header', () => press('Back')], ['the button of the phone or a swipe', () => act(async () => swipeBack())]])(
    'asks before %s closes it', async (_way, leave) => {
      await toTheCode();
      await leave();
      expect(screen.getByText('Leave without keeping it?')).toBeOnTheScreen();
      expect(left).not.toHaveBeenCalled();
      await press('Stay here');
      expect(screen.getByText(/ABCD EFGH/)).toBeOnTheScreen();
      expect(left).not.toHaveBeenCalled();
      await leave();
      await press('Leave');
      expect(left).toHaveBeenCalledTimes(1);
    });
  it('lets go without a question once it is kept', async () => {
    await toTheCode();
    await press('I’ve put it somewhere safe');
    expect(left).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('Leave without keeping it?')).toBeNull();
  });
  it('leaves no trace of it in the database, the secure storage or an address', async () => {
    const t = await toTheCode();
    const db = t.runtime.scope().db;
    const tables = await db.all<{ name: string }>("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE '%fts%'");
    expect(tables.length).toBeGreaterThan(3);
    const kept = await Promise.all(tables.map(({ name }) => db.all(`SELECT * FROM "${name}"`)));
    const everything = JSON.stringify([kept, [...mockKeychain], [...t.keys.values], router.push.mock.calls, router.replace.mock.calls]);
    expect(everything).toContain('Ben');
    expect(everything).not.toMatch(/ABCD.?EFGH/);
  });
  it('says that nobody knows whether one was made when the answer got lost, and tries again without another mail', async () => {
    let calls = 0;
    const t = await visit(NOTHING, {
      create_recovery_code: () => {
        if (++calls === 1) throw new AppError('offline');
        return made.create_recovery_code;
      },
    });
    await confirm();
    expect(await screen.findByText(/can’t tell whether a code was made/)).toBeOnTheScreen();
    expect(screen.getByText(ERROR_TEXT.offline)).toBeOnTheScreen();
    await press('Try again');
    expect(await screen.findByText(/ABCD EFGH/)).toBeOnTheScreen();
    expect(t.auth.requests).toHaveLength(1);
  });
  it('does not say so when the server refused', async () => {
    await visit(NOTHING, { create_recovery_code: () => { throw new AppError('rate_limited'); } });
    await confirm();
    expect(await screen.findByText(ERROR_TEXT.rate_limited)).toBeOnTheScreen();
    expect(screen.queryByText(/can’t tell/)).toBeNull();
  });
  it('can be tried again when the first look failed', async () => {
    let calls = 0;
    await visit(NOTHING, {
      recovery_code_status: () => {
        if (++calls === 1) throw new AppError('offline');
        return NOTHING;
      },
    });
    expect(screen.getByText(ERROR_TEXT.offline)).toBeOnTheScreen();
    await press(/try again/i);
    expect(await screen.findByRole('button', { name: 'Email me a code' })).toBeOnTheScreen();
  });
});

describe('a code that exists', () => {
  it('is replaced only after a question that says until when it works', async () => {
    const t = await visit(WORKING);
    expect(screen.getByText(/You made a code on November 2, 2026\. It works now\./)).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Email me a code' })).toBeNull();
    await press('Make a new code');
    expect(screen.getByText(/^It works from .+\. Until then your old one still does\.$/)).toBeOnTheScreen();
    await press('Keep the old one');
    expect(screen.queryByRole('button', { name: 'Email me a code' })).toBeNull();
    await press('Make a new code');
    await fireEvent.press(screen.getAllByRole('button', { name: 'Make a new code' }).at(-1)!);
    expect(await screen.findByRole('button', { name: 'Email me a code' })).toBeOnTheScreen();
    expect(t.server.count('create_recovery_code')).toBe(0);
  });
  it('never promises an old one that does not work yet', async () => {
    await visit({ working: null, waiting: WAITING });
    expect(screen.getByText(`A new code is waiting. It works from ${day}.`)).toBeOnTheScreen();
    await press('Make a new code');
    expect(screen.queryByText(/old one still does/)).toBeNull();
    expect(screen.getByText(/still waiting is gone/)).toBeOnTheScreen();
  });
  it('is removed after a question and without a mail', async () => {
    const t = await visit(WORKING);
    await press('Remove my recovery code');
    expect(t.server.count('remove_recovery_code')).toBe(0);
    await press('Remove');
    await waitFor(() => expect(screen.getByRole('button', { name: 'Email me a code' })).toBeOnTheScreen());
    expect(t.server.count('remove_recovery_code')).toBe(1);
    expect(t.auth.requests).toEqual([]);
  });
  it('stays, with a reason, when it could not be removed', async () => {
    await visit(WORKING, { remove_recovery_code: () => { throw new AppError('offline'); } });
    await press('Remove my recovery code');
    await press('Remove');
    expect(await screen.findByText(ERROR_TEXT.offline)).toBeOnTheScreen();
    expect(screen.getByText('Remove it?')).toBeOnTheScreen();
  });
});

describe('the row under Account', () => {
  it.each([
    ['Not made yet', NOTHING], ['Made on November 2, 2026', WORKING], [`Works from ${day}`, { ...WORKING, waiting: WAITING }],
  ])('says "%s"', async (words, status) => {
    await show(<AccountScreen />, { replies: { recovery_code_status: status } });
    expect(await screen.findByText(words)).toBeOnTheScreen();
    await press(/Recovery code/);
    expect(router.push).toHaveBeenCalledWith('/settings/recovery-code');
  });
  it('is not there for a child, and the page behind it does nothing', async () => {
    await show(<AccountScreen />, { band: 'child' });
    expect(screen.queryByText('Recovery code')).toBeNull();
    await screen.unmount();
    const t = await visit(NOTHING, {}, { band: 'child' });
    expect(screen.getByText(ERROR_TEXT.not_allowed)).toBeOnTheScreen();
    expect(t.server.count('recovery_code_status')).toBe(0);
  });
  it('is not there for the store reviewers', async () => {
    const reviewed = jest.replaceProperty(config as { reviewEmail: string }, 'reviewEmail', 'ana@example.test');
    try {
      await show(<AccountScreen />);
      expect(screen.queryByText('Recovery code')).toBeNull();
    } finally { reviewed.restore(); }
  });
});

describe('the news on Notes that a code was made', () => {
  const news = (waiting: object | null, replies = {}) => show(<WaitingCode />, { account: { recovery_waiting: waiting } as object, replies });
  const NEWS = `A recovery code was made for your account. It works from ${day}.`;

  it('is still there for somebody who comes when the code works already, with the same two answers', async () => {
    const late = { ...WAITING, works_from: '2025-03-05T12:00:00Z' };
    await news(late);
    expect(await screen.findByText('A recovery code was made for your account. It has worked since March 5, 2025.')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'It wasn’t me' })).toBeOnTheScreen();
    await press('It was me');
    await screen.unmount();
    await news(late);
    expect(screen.queryByText(/recovery code was made/)).toBeNull();
  });
  it('is there while it waits, and not without a code', async () => {
    await news(WAITING);
    expect(await screen.findByText(NEWS)).toBeOnTheScreen();
    await screen.unmount();
    await news(null);
    expect(screen.queryByText(/recovery code/)).toBeNull();
  });
  it('is hidden for this code by "It was me", also after a restart, but not for the next one', async () => {
    await news(WAITING);
    await press('It was me');
    expect(screen.queryByText(NEWS)).toBeNull();
    await screen.unmount();
    await news(WAITING);
    expect(screen.queryByText(NEWS)).toBeNull();
    await screen.unmount();
    // Made on the same day by somebody else.
    await news({ ...WAITING, id: 'two' });
    expect(await screen.findByText(NEWS)).toBeOnTheScreen();
  });
  it('undoes it with one button: the devices first, then the code', async () => {
    const calls: string[] = [];
    const t = await news(WAITING, {
      revoke_other_sessions: () => void calls.push('devices'),
      remove_recovery_code: () => void calls.push('code'),
    });
    await press('It wasn’t me');
    expect(calls).toEqual([]);
    expect(screen.getByText(/change the password of your mailbox/)).toBeOnTheScreen();
    t.server.mailboxes.get(t.auth.user!.id)!.account.recovery_waiting = null;
    await press('Remove it and sign out my other devices');
    expect(await screen.findByText('The code is gone and your other devices are signed out.')).toBeOnTheScreen();
    expect(calls).toEqual(['devices', 'code']);
    await waitFor(() => expect(screen.queryByText(NEWS)).toBeNull());
  });
  it('stays, with a reason, when that failed', async () => {
    await news(WAITING, { remove_recovery_code: () => { throw new AppError('offline'); } });
    await press('It wasn’t me');
    await press('Remove it and sign out my other devices');
    expect(await screen.findByText(ERROR_TEXT.offline)).toBeOnTheScreen();
    await press('Not now');
    expect(screen.getByText(NEWS)).toBeOnTheScreen();
  });
});
