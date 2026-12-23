import '../people/natives';

import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';

import FamilyStartScreen from '@/app/family/start';
import { useConsent } from '@/features/family/consent';
import { NOTICE_VERSION } from '@/features/family/notice';
import { DeleteFlow } from '@/features/settings/DataFlows';
import { lostWords } from '@/features/settings/SignOut';
import { setAppForTests } from '@/state/app';

import { show } from '../people/render';

afterEach(async () => {
  await act(async () => useConsent.setState({ current: null }));
  setAppForTests(null);
});
const press = (name: string | RegExp) => fireEvent.press(screen.getByRole('button', { name }));

describe('deleting', () => {
  it.each([
    ['one’s own account', undefined, 'Delete my account', 'delete_my_account'],
    ['a child’s account', { id: 'kid', name: 'Kit', joined: true }, 'Delete Kit’s account', 'child_delete'],
  ])('%s needs the typed word and a code', async (_what, child, label, rpc) => {
    const t = await show(<DeleteFlow child={child} />);
    expect(screen.getByText(/disappears from both mailboxes/)).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Email me a code' })).toBeNull();
    await fireEvent.changeText(screen.getByLabelText('Type DELETE to confirm'), 'DELET');
    expect(screen.queryByRole('button', { name: 'Email me a code' })).toBeNull();
    await fireEvent.changeText(screen.getByLabelText('Type DELETE to confirm'), 'delete');
    await press('Email me a code');
    const confirm = await screen.findByRole('button', { name: label });
    expect(confirm).toBeDisabled();
    await fireEvent.press(confirm);
    await fireEvent.changeText(screen.getByLabelText(/6 digits/), '123456');
    expect(t.server.count(rpc)).toBe(0);
    await press(label);
    await waitFor(() => expect(t.server.count(rpc)).toBe(1));
  });
});

describe('permission for a child', () => {
  const start = async (mode: string) => {
    const t = await show(<FamilyStartScreen />, {
      replies: {
        consent_start: { consent_id: 'c1', mode, url: mode === 'live' ? 'https://check.example' : null },
        consent_status: { status: 'pending' },
      },
    });
    expect(screen.getByText('What we would collect')).toBeOnTheScreen();
    expect(screen.queryByLabelText('Child’s email')).toBeNull();
    expect(t.server.count('consent_start')).toBe(0);
    await press('I’ve read this, go on');
    await waitFor(() => expect(screen.queryByText('What we would collect')).toBeNull());
    expect(t.server.calls.find((c) => c.name === 'consent_start')?.args).toEqual({ p_notice_version: NOTICE_VERSION });
  };
  it('offers the test button in test mode', async () => {
    await start('test');
    expect(screen.getByRole('button', { name: 'Give test permission' })).toBeOnTheScreen();
  });
  it.each(['live', 'unavailable'])('has no test button in %s mode', async (mode) => {
    await start(mode);
    expect(screen.queryByText(/test/i)).toBeNull();
    expect(screen.queryByLabelText('Child’s email')).toBeNull();
    expect(screen.getByText(mode === 'live' ? 'Open the check' : 'Accounts for 12-year-olds aren’t open yet')).toBeOnTheScreen();
  });
  it('is for adults only', async () => {
    await show(<FamilyStartScreen />, { band: 'teen' });
    expect(screen.getByText('This is for parents and guardians')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: /go on/ })).toBeNull();
  });
});

it('names what signing out would lose', () => {
  expect(lostWords(0, 0)).toBeNull();
  expect(lostWords(2, 3)).toMatch(/2.*3/);
});
