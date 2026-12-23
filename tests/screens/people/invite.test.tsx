import { params, router } from './natives';

import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { Text } from 'react-native';

import InviteScreen from '@/app/invite/[code]';
import { setPendingInvite, usePendingInvite } from '@/features/people/pendingInvite';
import { setAppForTests } from '@/state/app';

import { show } from './render';

const CODE = 'ABCDE23456';
beforeEach(() => {
  params.code = CODE;
  router.replace.mockClear();
});
afterEach(async () => {
  await act(async () => setPendingInvite(null));
  setAppForTests(null);
});
const Kept = () => (
  <>
    <InviteScreen />
    <Text testID="kept">{usePendingInvite()}</Text>
  </>
);

it('keeps the invitation and goes to the start when signed out', async () => {
  const t = await show(<Kept />, { signedOut: true });
  await fireEvent.press(await screen.findByRole('button', { name: 'Continue' }));
  // Home is closed to somebody without an account: going there would leave them on this screen.
  expect(router.replace).toHaveBeenCalledWith('/welcome');
  expect(screen.getByTestId('kept')).toHaveTextContent(CODE);
  expect(t.server.count('redeem_invitation')).toBe(0);
});

it('tells a minor when the code came from an adult, and offers a way back', async () => {
  const t = await show(<InviteScreen />, {
    band: 'teen', replies: { redeem_invitation: { ok: true, request_id: 'req-9', other_is_adult: true } },
  });
  await fireEvent.press(screen.getByRole('button', { name: 'I know them, send request' }));
  expect(await screen.findByText('The code came from an adult')).toBeOnTheScreen();
  await fireEvent.press(screen.getByRole('button', { name: 'Take my request back' }));
  await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/people'));
  expect(t.server.calls.find((c) => c.name === 'cancel_request')?.args).toEqual({ p_id: 'req-9' });
});

it('asks before using the code', async () => {
  const t = await show(<InviteScreen />, { band: 'teen' });
  expect(screen.getByText('Do you know this person in real life?')).toBeOnTheScreen();
  expect(t.server.count('redeem_invitation')).toBe(0);
  await fireEvent.press(screen.getByRole('button', { name: 'I know them, send request' }));
  await waitFor(() => expect(t.server.count('redeem_invitation')).toBe(1));
  expect(await screen.findByText('Your request is on its way')).toBeOnTheScreen();
  expect(screen.queryByText('The code came from an adult')).toBeNull();
});
