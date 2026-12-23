import { router } from '../people/natives';

import { fireEvent, screen, waitFor } from '@testing-library/react-native';

import EmailScreen from '@/app/settings/email';
import AccountScreen from '@/app/settings/account';
import NotificationsScreen from '@/app/settings/notifications';
import { actions } from '@/data';
import { AppError, ERROR_TEXT } from '@/domain/errors';
import { setAppForTests } from '@/state/app';

import { press, show } from '../people/render';

const change = { requestEmailChange: jest.fn(async () => undefined), confirmEmailChange: jest.fn(async () => ({ othersSignedOut: true })) };
beforeEach(() => {
  jest.clearAllMocks();
  Object.assign(actions, change);
});
afterEach(() => setAppForTests(null));

const oldCode = () => screen.getByLabelText('Code from ana@example.test, 8 digits');
const newCode = () => screen.getByLabelText('Code from new@example.test, 8 digits');
async function ask(address: string) {
  await show(<EmailScreen />);
  await fireEvent.changeText(screen.getByLabelText('New email'), address);
  await press('Email me both codes');
}

describe('changing the email address', () => {
  it('says before anything is sent that both mailboxes are needed', async () => {
    await show(<EmailScreen />);
    expect(screen.getByText(/open both mailboxes/)).toBeOnTheScreen();
    expect(screen.getByText(/before you lose the old address/)).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Email me both codes' })).toBeDisabled();
  });
  it('needs both codes', async () => {
    await ask(' new@example.test ');
    expect(change.requestEmailChange).toHaveBeenCalledWith('new@example.test');
    const confirm = () => screen.getByRole('button', { name: 'Change my email' });
    await fireEvent.changeText(oldCode(), '11111111');
    expect(confirm()).toBeDisabled();
    await fireEvent.changeText(oldCode(), '');
    await fireEvent.changeText(newCode(), '22222222');
    expect(confirm()).toBeDisabled();
    await fireEvent.changeText(oldCode(), '11111111');
    await press('Change my email');
    expect(change.confirmEmailChange).toHaveBeenCalledWith({ newEmail: 'new@example.test', oldCode: '11111111', newCode: '22222222' });
    await waitFor(() => expect(router.back).toHaveBeenCalled());
  });
  it.each([true, false])('names the other devices only when they are still signed in (signed out: %s)', async (othersSignedOut) => {
    change.confirmEmailChange.mockResolvedValueOnce({ othersSignedOut });
    await ask('new@example.test');
    await fireEvent.changeText(oldCode(), '11111111');
    await fireEvent.changeText(newCode(), '22222222');
    await press('Change my email');
    expect(await screen.findByText(/From now on you sign in with new@example\.test\./)).toBeOnTheScreen();
    expect(screen.queryByText(/other devices are still signed in/) === null).toBe(othersSignedOut);
  });
  it('stays and empties both fields when a code was wrong or has expired', async () => {
    change.confirmEmailChange.mockRejectedValueOnce(new AppError('wrong_code'));
    await ask('new@example.test');
    await fireEvent.changeText(oldCode(), '11111111');
    await fireEvent.changeText(newCode(), '22222222');
    await press('Change my email');
    expect(await screen.findByText(ERROR_TEXT.wrong_code)).toBeOnTheScreen();
    expect([oldCode().props.value, newCode().props.value]).toEqual(['', '']);
    expect(router.back).not.toHaveBeenCalled();
  });
  it('asks for nothing when it is the same address', async () => {
    await ask('Ana@example.test');
    expect(change.requestEmailChange).not.toHaveBeenCalled();
    expect(screen.getByText('That’s the address you already use.')).toBeOnTheScreen();
  });
});

it('tells a child before their 13th birthday that the guardian’s part ends', async () => {
  await show(<AccountScreen />, { band: 'child', account: { guardian: { display_name: 'Mina', sharing_enabled: true } } });
  expect(screen.getByText(/ends at 13, on the first day of the month after your birthday/)).toBeOnTheScreen();
});
it('says nothing of the kind to people without a guardian', async () => {
  await show(<AccountScreen />, { band: 'teen' });
  expect(screen.queryByText(/ends at 13/)).toBeNull();
});

it('leads from Notifications to the people one can keep quiet', async () => {
  const navigate = jest.fn();
  Object.assign(router, { navigate });
  await show(<NotificationsScreen />);
  await fireEvent.press(await screen.findByRole('button', { name: /One person at a time/ }));
  expect(navigate).toHaveBeenCalledWith('/people');
});
