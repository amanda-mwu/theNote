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
const YEAR = new Date().getUTCFullYear();
/** With a birthday in December, this year makes someone 12 in every month. */
const AT_12 = YEAR - 13;
const typeCode = (code: string) => fireEvent.changeText(screen.getByLabelText('Code from your parent, 6 digits'), code);
const WRONG = /isn’t the right code/;
const USED_UP = /too many tries\. Ask your parent to make a new code/;

async function show(element: React.ReactElement, state: string, enrollments: Offer[]) {
  const made = makeRuntime();
  made.deps.now = Date.now; // the profile asks the real calendar, so the lock on the age has to as well
  const runtime = made.restart();
  const t = { ...made, runtime, state: () => runtime.store.getState() };
  Object.assign(t.server.add(ANA, 'child'), { state, enrollments });
  t.auth.user = { id: ANA, email: 'kit@example.test' };
  setAppForTests(t.runtime);
  await t.runtime.start();
  await render(element);
  return { ...t, sent: (name: string) => t.server.calls.filter((c) => c.name === name).map((c) => c.args) };
}
async function fillIn(year: number) {
  await fireEvent.press(screen.getAllByRole('radio', { name: /fox/i })[0]!);
  await fireEvent.press(screen.getByRole('radio', { name: 'December' }));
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
    expect(screen.queryByLabelText('Your name')).toBeNull();
    expect(screen.getByRole('button', { name: 'Continue' })).toBeDisabled();
    await typeCode('482913');
    await press('Continue');
    expect(screen.getByLabelText('Your name').props.value).toBe('Kit');
    await fillIn(AT_12);
    await press('Agree and continue');
    await waitFor(() => expect(t.sent('create_profile')).toMatchObject([{ p_enrollment_id: 'e-mina', p_pairing_code: '482913', p_display_name: 'Kit' }]));
  });
  it('asks again after a wrong code and keeps what was filled in', async () => {
    const t = await show(<Profile />, 'child_enrolled', offers.slice(0, 1));
    await press(/mi•••@example.com/);
    await typeCode('111111');
    await press('Continue');
    await fireEvent.changeText(screen.getByLabelText('Your name'), 'Kitty');
    await fillIn(AT_12);
    t.server.failNext('create_profile', 'wrong_code');
    await press('Agree and continue');
    expect(await screen.findByText(WRONG)).toBeOnTheScreen();
    await typeCode('482913');
    expect(screen.queryByText(WRONG)).toBeNull();
    await press('Continue');
    await waitFor(() =>
      expect(t.sent('create_profile').map((a) => [a.p_pairing_code, a.p_display_name])).toEqual([['111111', 'Kitty'], ['482913', 'Kitty']]),
    );
  });
  it('lets them stop at the code without accepting anybody', async () => {
    const t = await show(<Profile />, 'child_enrolled', offers.slice(0, 1));
    await press(/mi•••@example.com/);
    await press('I don’t know this person');
    expect(screen.getByText('Ask your parent or guardian')).toBeOnTheScreen();
    expect(screen.queryByLabelText(/6 digits/)).toBeNull();
    await press('Sign out');
    await waitFor(() => expect(t.auth.user).toBeNull());
    expect(t.sent('create_profile')).toEqual([]);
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

it('opens a resting account only after the person agreed and typed the code', async () => {
  const t = await show(<Permission />, 'consent_required', offers);
  expect(t.sent('accept_guardian')).toEqual([]);
  await press(/xx•••@example.com/);
  expect(t.sent('accept_guardian')).toEqual([]);
  await typeCode('482913');
  await press('Open my account');
  await waitFor(() => expect(t.sent('accept_guardian')).toEqual([{ p_enrollment_id: 'e-other', p_pairing_code: '482913' }]));
  await waitFor(() => expect(t.state().session.state).toBe('ready'));
});

it('allows five tries on a resting account, then sends them to their parent for a new code', async () => {
  const t = await show(<Permission />, 'consent_required', offers.slice(0, 1));
  await press(/mi•••@example.com/);
  for (let i = 1; i <= 5; i++) {
    t.server.failNext('accept_guardian', 'wrong_code');
    await typeCode('111111');
    await press('Open my account');
    await waitFor(() => expect(t.sent('accept_guardian')).toHaveLength(i));
    expect(await screen.findByText(i < 5 ? WRONG : USED_UP)).toBeOnTheScreen();
    expect(screen.queryByText(i < 5 ? USED_UP : WRONG)).toBeNull();
  }
  // With the new code it goes on from here.
  await typeCode('482913');
  await press('Open my account');
  await waitFor(() => expect(t.sent('accept_guardian')).toHaveLength(6));
});

it('lets somebody with a resting account stop at the code', async () => {
  const t = await show(<Permission />, 'consent_required', offers.slice(0, 1));
  await press(/mi•••@example.com/);
  await press('I don’t know this person');
  expect(screen.getByText('Ask your parent or guardian')).toBeOnTheScreen();
  expect(t.sent('accept_guardian')).toEqual([]);
});

it.each([['nobody waiting', []], ['a guardian waiting', offers]])('offers deleting a resting account with %s', async (_who, waiting) => {
  await show(<Permission />, 'consent_required', waiting);
  await press('Delete my account');
  expect(screen.getByText('Delete your account for good?')).toBeOnTheScreen();
  expect(screen.getByLabelText('Type DELETE to confirm')).toBeOnTheScreen();
});
