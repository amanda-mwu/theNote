/** Getting back in with the recovery code, when the old mailbox is gone. */
import { router } from '../letters/natives';

import { act, fireEvent, screen } from '@testing-library/react-native';
import { AccessibilityInfo } from 'react-native';

import Email from '@/app/(start)/email';
import Recover from '@/app/(start)/recover';
import type { Recovered } from '@/data/auth';
import { AppError, ERROR_TEXT, type ErrorCode } from '@/domain/errors';
import { setStartFlow, useStartFlow } from '@/features/start/flow';
import { setAppForTests } from '@/state/app';

import { makeRuntime } from '../../data/helpers';
import { left, swipeBack } from '../people/natives';
import { press } from '../people/render';
import { render, said } from './render';

const CODE = 'abcd efgh jkmn pqrs tvwx yz23';
const NEW = 'new@example.test';

let t: ReturnType<typeof makeRuntime>;
beforeEach(async () => {
  jest.clearAllMocks();
  t = makeRuntime();
  setAppForTests(t.runtime);
  await t.runtime.start();
  setStartFlow({ email: '', purpose: 'signIn' });
});
afterEach(() => setAppForTests(null));

const mailed = () => screen.getByLabelText('Code from the email, 8 digits');
const refuse = (code: ErrorCode) => async () => {
  throw new AppError(code);
};
async function ask(code = CODE) {
  await render(<Recover />);
  await fireEvent.changeText(screen.getByLabelText('Recovery code'), code);
  await fireEvent.changeText(screen.getByLabelText('New email'), ` ${NEW} `);
  await press('Email me a code');
}
async function enter(code = '33333333') {
  await fireEvent.changeText(mailed(), code);
  await press('Get back in');
}

it('is offered to whoever signs in, not to whoever signs up', async () => {
  await render(<Email />);
  await press('I can’t reach my old email');
  expect(router.push).toHaveBeenCalledWith('/recover');
  await screen.unmount();
  setStartFlow({ purpose: 'signUp' });
  await render(<Email />);
  expect(screen.queryByRole('button', { name: 'I can’t reach my old email' })).toBeNull();
});

it('leads to the ordinary sign-in with the new address, and puts no code into an address', async () => {
  const finish = jest.spyOn(t.auth, 'finishRecovery');
  await ask();
  expect(screen.getByText(`If the recovery code is right, an 8-digit code is on its way to ${NEW}.`)).toBeOnTheScreen();
  await enter();
  expect(finish).toHaveBeenCalledWith({ recoveryCode: CODE, newEmail: NEW, mailedCode: '33333333' });
  expect(await screen.findByText('Your account has moved')).toBeOnTheScreen();
  expect(said()).toContain('second code to the same address');
  expect(said()).not.toMatch(/abcd/i);
  await press('Enter the second code');
  expect(useStartFlow.getState()).toMatchObject({ email: NEW, purpose: 'signIn' });
  expect(router.replace.mock.calls).toEqual([['/code']]);
  expect(t.auth.requests.map((r) => r.request)).toEqual(['recovery']);
});

it('asks for the second code itself when the server could not send it', async () => {
  t.auth.finishRecovery = async () => ({ moved: true, codeSent: false });
  await ask();
  await enter();
  await press('Email me a code');
  expect(t.auth.requests.at(-1)).toEqual({ email: NEW, request: { purpose: 'signIn' } });
  expect(router.replace).toHaveBeenCalledWith('/code');
});

describe('before the mailed code', () => {
  it.each<[ErrorCode, string | RegExp]>([
    ['invalid_input', /should look like/], ['invalid_code', /isn’t a complete recovery code/], ['offline', ERROR_TEXT.offline],
    ['rate_limited', ERROR_TEXT.rate_limited], ['check_failed', ERROR_TEXT.check_failed], ['unknown', ERROR_TEXT.unknown],
  ])('%s keeps what was typed', async (code, words) => {
    t.auth.requestRecovery = refuse(code);
    await ask();
    expect(await screen.findByText(words)).toBeOnTheScreen();
    expect(screen.getByLabelText('Recovery code').props.value).toBe(CODE);
    expect(screen.queryByText(/on its way/)).toBeNull();
  });
  it('counts what was typed without spaces, and keeps the code out of the keyboard’s memory', async () => {
    await render(<Recover />);
    await fireEvent.changeText(screen.getByLabelText('Recovery code'), 'abcd-ef g');
    expect(screen.getByText('7 of 24 letters and numbers')).toBeOnTheScreen();
    expect(screen.getByLabelText('Recovery code').props).toMatchObject({ autoCorrect: false, spellCheck: false, autoComplete: 'off', importantForAutofill: 'no' });
  });
});

describe('after the mailed code', () => {
  it('a wrong one can be typed again', async () => {
    await ask();
    await enter('11111111');
    expect(await screen.findByText(/didn’t match or has expired/)).toBeOnTheScreen();
    expect(mailed().props.value).toBe('');
    await enter();
    expect(await screen.findByText('Your account has moved')).toBeOnTheScreen();
  });
  it.each<[ErrorCode, RegExp]>([
    ['invalid_code', /used already, you made a newer one, or it’s less than 7 days old/], ['suspended', /account is paused/], ['not_allowed', /can’t be moved to this address/],
    ['reauth_required', /took a little too long/], ['not_signed_in', /took a little too long/],
  ])('%s starts again with a reason', async (code, words) => {
    t.auth.finishRecovery = refuse(code);
    await ask();
    await enter();
    expect(await screen.findByText(words)).toBeOnTheScreen();
    expect(screen.getByLabelText('Recovery code').props.value).toBe(CODE);
    expect(screen.queryByRole('button', { name: 'Sign in with this address' })).toBeNull();
  });
  it.each<ErrorCode>(['offline', 'unknown'])('%s can go on where it stopped, or with the ordinary sign-in', async (code) => {
    const real = t.auth.finishRecovery;
    t.auth.finishRecovery = refuse(code);
    await ask();
    await enter();
    expect(await screen.findByText(ERROR_TEXT[code])).toBeOnTheScreen();
    expect(screen.getByText(/may have moved already/)).toBeOnTheScreen();
    expect(mailed().props.value).toBe('33333333');
    t.auth.finishRecovery = real;
    await press('Get back in');
    expect(await screen.findByText('Your account has moved')).toBeOnTheScreen();
  });
  it('an address that has an account can simply sign in: the answer of the first try may have been lost', async () => {
    t.auth.finishRecovery = refuse('profile_exists');
    await ask();
    await enter();
    expect(await screen.findByText(new RegExp(`^${NEW} already has an account`))).toBeOnTheScreen();
    await press('Sign in with this address');
    expect(t.auth.requests.at(-1)).toEqual({ email: NEW, request: { purpose: 'signIn' } });
    expect(useStartFlow.getState()).toMatchObject({ email: NEW, purpose: 'signIn' });
    expect(router.replace).toHaveBeenCalledWith('/code');
  });
});

describe('when nobody can tell whether the account moved', () => {
  const WORDS = 'We can’t tell whether it worked';
  async function unsure() {
    const announced = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
    t.auth.finishRecovery = async () => ({ moved: 'unknown' });
    await ask();
    await enter();
    expect(await screen.findByText(WORDS)).toBeOnTheScreen();
    return announced;
  }
  it('claims nothing, and says so on an iPhone too', async () => {
    const announced = await unsure();
    expect(said()).not.toMatch(/has moved|used up|signed out|second code/);
    expect(announced.mock.calls).toEqual([[WORDS]]);
    expect(t.auth.requests.map((r) => r.request)).toEqual(['recovery']);
  });
  it('an ordinary code for the new address signs in', async () => {
    await unsure();
    await press('Sign in with this address');
    expect(t.auth.requests.at(-1)).toEqual({ email: NEW, request: { purpose: 'signIn' } });
    expect(useStartFlow.getState()).toMatchObject({ email: NEW, purpose: 'signIn' });
    expect(router.replace).toHaveBeenCalledWith('/code');
  });
  it.each([['the button', () => press('Start again')], ['the phone', () => act(async () => swipeBack())]])('with %s it starts again with what was typed', async (_way, back) => {
    await unsure();
    await back();
    expect(left).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Recovery code').props.value).toBe(CODE);
    expect(screen.queryByText(WORDS)).toBeNull();
  });
});

describe('going back', () => {
  it.each([['the header', () => press('Back')], ['the phone', () => act(async () => swipeBack())]])('with %s is one step, then the page', async (_way, back) => {
    await ask();
    await back();
    expect(left).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Recovery code').props.value).toBe(CODE);
    await back();
    expect(left).toHaveBeenCalledTimes(1);
  });
  it('waits while the account is moving', async () => {
    let done: (value: Recovered) => void = () => undefined;
    t.auth.finishRecovery = () => new Promise((resolve) => (done = resolve));
    await ask();
    await enter();
    await act(async () => swipeBack());
    expect(left).not.toHaveBeenCalled();
    expect(mailed()).toBeOnTheScreen();
    await act(async () => done({ moved: true, codeSent: true }));
    expect(screen.getByText('Your account has moved')).toBeOnTheScreen();
  });
});
