import '../people/natives';

import { fireEvent, screen, waitFor } from '@testing-library/react-native';

import Permission from '@/app/(start)/permission';
import Profile from '@/app/(start)/profile';
import type { Offer } from '@/features/start/Guardians';
import { setAppForTests } from '@/state/app';

import { ANA, makeRuntime } from '../../data/helpers';
import { render } from './render';

const press = (name: string | RegExp) => fireEvent.press(screen.getByRole('button', { name }));
const offers: Offer[] = [
  { enrollment_id: 'e-mina', guardian_name: 'Mina', display_name: 'Kit', guardian_email_hint: 'mi•••@example.com' },
  { enrollment_id: 'e-other', guardian_name: 'Mina', display_name: 'Kid', guardian_email_hint: 'xx•••@example.com' },
];
const YEAR = new Date().getFullYear();

async function show(element: React.ReactElement, state: string, enrollments: Offer[]) {
  const t = makeRuntime();
  Object.assign(t.server.add(ANA, 'child'), { state, enrollments });
  t.auth.user = { id: ANA, email: 'kit@example.test' };
  setAppForTests(t.runtime);
  await t.runtime.start();
  await render(element);
  return { ...t, sent: (name: string) => t.server.calls.filter((c) => c.name === name).map((c) => c.args) };
}
async function fillIn(year: number) {
  await fireEvent.press(screen.getAllByRole('radio', { name: /fox/i })[0]!);
  await fireEvent.press(screen.getByRole('radio', { name: 'January' }));
  await fireEvent.changeText(screen.getByLabelText('Year'), String(year));
}
beforeEach(() => jest.clearAllMocks());
afterEach(() => setAppForTests(null));

describe('making a profile at 12', () => {
  it('asks first who looks after them, and sends the one they agreed to', async () => {
    const t = await show(<Profile />, 'child_enrolled', offers);
    expect(screen.queryByLabelText('Your name')).toBeNull();
    expect(screen.getByText('Mina (mi•••@example.com) set up The Note for you.')).toBeOnTheScreen();
    expect(screen.getByText('Mina (xx•••@example.com) set up The Note for you.')).toBeOnTheScreen();
    await press(/mi•••@example.com/);
    expect(screen.getByLabelText('Your name').props.value).toBe('Kit');
    await fillIn(YEAR - 12);
    await press('Agree and continue');
    await waitFor(() => expect(t.sent('create_profile')).toMatchObject([{ p_enrollment_id: 'e-mina', p_display_name: 'Kit' }]));
  });
  it('offers a way out for someone they do not know', async () => {
    const t = await show(<Profile />, 'child_enrolled', offers.slice(0, 1));
    await press('I don’t know this person');
    expect(screen.getByText(/show this to a grown-up you trust/)).toBeOnTheScreen();
    expect(screen.queryByLabelText('Your name')).toBeNull();
    await press('Sign out');
    await waitFor(() => expect(t.auth.user).toBeNull());
    expect(t.sent('create_profile')).toEqual([]);
  });
  it('asks nothing about guardians when nobody set it up', async () => {
    await show(<Profile />, 'needs_profile', []);
    expect(screen.getByLabelText('Your name')).toBeOnTheScreen();
  });
});

it('says plainly that an address is refused', async () => {
  const t = await show(<Profile />, 'needs_profile', []);
  await fireEvent.changeText(screen.getByLabelText('Your name'), 'Kit');
  await fillIn(YEAR - 40);
  t.server.failNext('create_profile', 'not_allowed');
  await press('Agree and continue');
  expect(await screen.findByText(/can’t make an account with this address/)).toBeOnTheScreen();
});

it('opens a resting account only after the person agreed', async () => {
  const t = await show(<Permission />, 'consent_required', offers);
  expect(t.sent('accept_guardian')).toEqual([]);
  await press(/xx•••@example.com/);
  await waitFor(() => expect(t.sent('accept_guardian')).toEqual([{ p_enrollment_id: 'e-other' }]));
  await waitFor(() => expect(t.state().session.state).toBe('ready'));
});
