import { params, router } from './natives';

import { act, fireEvent, screen } from '@testing-library/react-native';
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
  // Notes is closed to somebody without an account: going there would leave them on this screen.
  expect(router.replace).toHaveBeenCalledWith('/welcome');
  expect(screen.getByTestId('kept')).toHaveTextContent(CODE);
  expect(t.server.count('redeem_invitation')).toBe(0);
});

it('is taken up once, by whoever is signed in', async () => {
  await act(async () => setPendingInvite(CODE));
  await show(<Kept />);
  expect(await screen.findByRole('button', { name: /send request/i })).toBeOnTheScreen();
  expect(screen.getByTestId('kept')).toHaveTextContent('');
});

const SENT = { ok: true, request_id: 'req-9', other_is_adult: null };
const redeemed = (t: Awaited<ReturnType<typeof show>>) =>
  t.server.calls.filter((c) => c.name === 'redeem_invitation').map((c) => c.args.p_adult_confirmed ?? false);

describe('a minor with a code from an adult', () => {
  const open = async () => {
    const t = await show(<InviteScreen />, {
      band: 'teen',
      replies: {
        redeem_invitation: (args: { p_adult_confirmed?: boolean }) =>
          args.p_adult_confirmed ? { ...SENT, other_is_adult: true } : { ok: false, request_id: null, other_is_adult: true },
      },
    });
    await fireEvent.press(screen.getByRole('button', { name: 'I know them, send request' }));
    expect(await screen.findByText('This invitation is from an adult. Do you know them in real life?')).toBeOnTheScreen();
    expect(screen.queryByText('Your request is on its way')).toBeNull();
    expect(redeemed(t)).toEqual([false]);
    return t;
  };
  it('sends nothing when they say no', async () => {
    const t = await open();
    await fireEvent.press(screen.getByRole('button', { name: 'No, don’t connect' }));
    expect(router.replace).toHaveBeenCalledWith('/people');
    expect(redeemed(t)).toEqual([false]);
  });
  it('confirms only when they say yes', async () => {
    const t = await open();
    await fireEvent.press(screen.getByRole('button', { name: 'Yes, I know them' }));
    expect(await screen.findByText('Your request is on its way')).toBeOnTheScreen();
    expect(redeemed(t)).toEqual([false, true]);
  });
});

it('asks before using the code', async () => {
  const t = await show(<InviteScreen />, { band: 'teen', replies: { redeem_invitation: SENT } });
  expect(screen.getByText('Do you know this person in real life?')).toBeOnTheScreen();
  expect(redeemed(t)).toEqual([]);
  await fireEvent.press(screen.getByRole('button', { name: 'I know them, send request' }));
  expect(await screen.findByText('Your request is on its way')).toBeOnTheScreen();
  expect(redeemed(t)).toEqual([false]);
});

it('says when the two are already connected', async () => {
  await show(<InviteScreen />, { replies: { redeem_invitation: { ...SENT, request_id: null } } });
  await fireEvent.press(screen.getByRole('button', { name: 'Send request' }));
  expect(await screen.findByText('You’re already connected')).toBeOnTheScreen();
  expect(screen.queryByText('Your request is on its way')).toBeNull();
});
