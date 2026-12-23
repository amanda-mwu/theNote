import { params } from '../people/natives';

import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';

import ChildScreen from '@/app/family/[id]/index';
import FamilyStartScreen from '@/app/family/start';
import type { Child } from '@/domain/types';
import { useConsent } from '@/features/family/consent';
import { setAppForTests } from '@/state/app';

import { ANA } from '../../data/helpers';
import { show } from '../people/render';

afterEach(async () => {
  await act(async () => useConsent.setState({ current: null }));
  setAppForTests(null);
});
const press = (name: string | RegExp) => fireEvent.press(screen.getByRole('button', { name }));
const spoken = (code: string) => screen.queryByLabelText(`Code: ${code.split('').join(', ')}`);
const ADVICE = 'Tell it to your child yourself. Don’t send it to anyone else.';

describe('while the child has not joined', () => {
  const open = (patch: Partial<Child>, replies = {}) => {
    params.id = 'enrol-1';
    const kit: Child = {
      enrollment_id: 'enrol-1', child_id: null, display_name: 'Kit', status: 'invited', pairing_code: '482913', sharing_enabled: true,
      connections: [], pending: [], ...patch,
    };
    return show(<ChildScreen />, { account: { children: [kit] }, replies });
  };
  it('shows the code, speaks it digit by digit, and replaces it', async () => {
    const t = await open({}, { child_new_pairing_code: { pairing_code: '007315' } });
    expect(spoken('482913')).toBeOnTheScreen();
    expect(screen.getByText(ADVICE)).toBeOnTheScreen();
    await press('Make a new code');
    await waitFor(() => expect(spoken('007315')).toBeOnTheScreen());
    expect(spoken('482913')).toBeNull();
    expect(t.server.calls.filter((c) => c.name === 'child_new_pairing_code').map((c) => c.args)).toEqual([{ p_enrollment_id: 'enrol-1' }]);
  });
  it('says when the code is used up', async () => {
    await open({ pairing_code: null });
    expect(screen.getByText(/last code doesn’t work anymore/)).toBeOnTheScreen();
    expect(screen.queryByText(ADVICE)).toBeNull();
    expect(screen.getByRole('button', { name: 'Make a new code' })).toBeOnTheScreen();
  });
  it('has no code once the child has joined', async () => {
    await open({ child_id: 'kid', status: 'active', pairing_code: null });
    expect(screen.queryByText('The code for Kit')).toBeNull();
  });
});

describe('at the end of the setup', () => {
  const finish = async (code: string | null) => {
    await act(async () => useConsent.setState({ current: { userId: ANA, consent: { consent_id: 'c1', mode: 'test', url: null }, granted: true } }));
    const t = await show(<FamilyStartScreen />, {
      replies: { child_enroll: { enrollment_id: 'enrol-1', pairing_code: code }, child_new_pairing_code: { pairing_code: '007315' } },
    });
    await fireEvent.changeText(screen.getByLabelText('Child’s name'), 'Kit');
    await fireEvent.changeText(screen.getByLabelText('Child’s email'), 'kit@example.test');
    await press('Save');
    return t;
  };
  it('shows the code to the parent, who can replace it', async () => {
    const t = await finish('482913');
    expect(await screen.findByText('Kit can join now')).toBeOnTheScreen();
    expect(spoken('482913')).toBeOnTheScreen();
    expect(screen.getByText(ADVICE)).toBeOnTheScreen();
    await press('Make a new code');
    await waitFor(() => expect(spoken('007315')).toBeOnTheScreen());
    expect(t.server.calls.find((c) => c.name === 'child_new_pairing_code')?.args).toEqual({ p_enrollment_id: 'enrol-1' });
  });
  it('asks for no code when the child had joined before', async () => {
    await finish(null);
    expect(await screen.findByText('Kit can use The Note again')).toBeOnTheScreen();
    expect(screen.queryByText('The code for Kit')).toBeNull();
  });
});
