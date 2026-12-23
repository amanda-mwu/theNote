/** The first minutes: the welcome pages, the code from the email, and an invitation that has to survive them. */
import { router } from '../letters/natives';

import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { AppState, Text } from 'react-native';

import Code from '@/app/(start)/code';
import Welcome from '@/app/(start)/welcome';
import { RESEND_SECONDS } from '@/data';
import { AppError, ERROR_TEXT } from '@/domain/errors';
import { restorePendingInvite, setPendingInvite, useKeepInvite, usePendingInvite } from '@/features/people/pendingInvite';
import { setStartFlow } from '@/features/start/flow';
import { setAppForTests } from '@/state/app';

import { ANA, makeRuntime, tick } from '../../data/helpers';
import { render } from './render';

const mockKeychain = new Map<string, string>();
jest.mock('@/data/platform/keychain', () => ({
  keychain: {
    get: async (key: string) => mockKeychain.get(key) ?? null,
    set: async (key: string, value: string) => void mockKeychain.set(key, value),
    remove: async (key: string) => void mockKeychain.delete(key),
  },
}));
const KEY = 'thenote.invitation';
const CODE = 'ABCDE23456';
const settle = () => act(async () => tick(20));

let t: ReturnType<typeof makeRuntime>;
beforeEach(async () => {
  jest.clearAllMocks();
  t = makeRuntime();
  t.server.add(ANA);
  setAppForTests(t.runtime);
  await t.runtime.start();
});
afterEach(async () => {
  await act(async () => {
    setPendingInvite(null);
    setStartFlow({ email: '', purpose: 'signIn' });
    await tick();
  });
  setAppForTests(null);
});

describe('welcome', () => {
  it('starts with what The Note is for, and turns its pages', async () => {
    await render(<Welcome />);
    expect(screen.getByText('Leave a little something.')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Create an account' })).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByText('Questions can wait.')).toBeOnTheScreen();
    expect(screen.queryByText('Leave a little something.')).toBeNull();
  });
  it('is one page for whoever holds an invitation', async () => {
    await act(async () => setPendingInvite(CODE));
    await render(<Welcome />);
    expect(screen.getByText('Someone invited you.')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Next' })).toBeNull();
    expect(screen.queryByLabelText(/^Page 1/)).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Create an account' }));
    expect(router.push).toHaveBeenCalledWith('/age');
  });
});

describe('the code from the email', () => {
  const field = () => screen.getByLabelText('Code from the email, 8 digits');
  beforeEach(() => setStartFlow({ email: 'ana@example.test', purpose: 'signIn' }));

  it('is sent once the eighth digit is there', async () => {
    const verify = jest.spyOn(t.auth, 'verifyCode');
    await render(<Code />);
    await fireEvent.changeText(field(), '1234567');
    expect(verify).not.toHaveBeenCalled();
    await fireEvent.changeText(field(), '12345678');
    await waitFor(() => expect(verify).toHaveBeenCalledWith('ana@example.test', '12345678'));
  });
  it('that has expired says so, empties the field and signs nobody in', async () => {
    t.auth.verifyCode = async () => {
      throw new AppError('wrong_code');
    };
    await render(<Code />);
    await fireEvent.changeText(field(), '12345678');
    expect(await screen.findByText(ERROR_TEXT.wrong_code)).toBeOnTheScreen();
    expect(field().props.value).toBe('');
    expect(t.state().session.userId).toBeNull();
  });
  it('makes room for the new one when another is sent', async () => {
    jest.useFakeTimers();
    try {
      await render(<Code />);
      await fireEvent.changeText(field(), '123');
      for (let i = 0; i < RESEND_SECONDS; i++) await act(async () => jest.advanceTimersByTime(1000));
      await fireEvent.press(screen.getByRole('button', { name: 'Send a new code' }));
      await act(async () => undefined);
      expect(t.auth.requests).toHaveLength(1);
      expect(field().props.value).toBe('');
    } finally {
      jest.useRealTimers();
    }
  });
});

describe('an invitation that waits', () => {
  const Held = () => {
    useKeepInvite();
    return <Text testID="held">{usePendingInvite() ?? 'none'}</Text>;
  };
  const held = () => screen.getByTestId('held');
  /** What storage holds when the app was closed right after an invitation. */
  const closedWith = async (code: string) => {
    await act(async () => {
      setPendingInvite(code);
      await tick();
      const kept = mockKeychain.get(KEY)!;
      setPendingInvite(null);
      await tick();
      mockKeychain.set(KEY, kept);
    });
  };

  it('is still there after the app was closed', async () => {
    await closedWith(CODE);
    await render(<Held />);
    await settle();
    expect(held()).toHaveTextContent(CODE);
  });
  it.each([['a day later', 24 * 60 * 60 * 1000 + 1], ['when the clock went back', -1000]])('is forgotten %s', async (_when, later) => {
    await closedWith(CODE);
    const now = Date.now();
    const clock = jest.spyOn(Date, 'now').mockReturnValue(now + later);
    await render(<Held />);
    await settle();
    clock.mockRestore();
    expect(held()).toHaveTextContent('none');
    expect(mockKeychain.has(KEY)).toBe(false);
  });
  it('is forgotten a day later also when the app was never closed', async () => {
    const back: ((state: 'active') => void)[] = [];
    const { addEventListener } = AppState;
    AppState.addEventListener = (_, listener) => {
      back.push(listener as (typeof back)[number]);
      return { remove: () => undefined } as ReturnType<typeof addEventListener>;
    };
    await render(<Held />);
    await act(async () => setPendingInvite(CODE));
    const day = Date.now() + 24 * 60 * 60 * 1000;
    const clock = jest.spyOn(Date, 'now').mockReturnValue(day - 60_000);
    await act(async () => back.forEach((active) => active('active')));
    expect(held()).toHaveTextContent(CODE);
    clock.mockReturnValue(day + 60_000);
    expect(mockKeychain.has(KEY)).toBe(true);
    await act(async () => back.forEach((active) => active('active')));
    await settle();
    clock.mockRestore();
    AppState.addEventListener = addEventListener;
    expect(held()).toHaveTextContent('none');
    expect(mockKeychain.has(KEY)).toBe(false);
  });
  it('is not handed out a day later, even before the app was away', async () => {
    await act(async () => setPendingInvite(CODE));
    const clock = jest.spyOn(Date, 'now').mockReturnValue(Date.now() + 24 * 60 * 60 * 1000 + 1);
    const Reader = () => <Text testID="held">{usePendingInvite() ?? 'none'}</Text>;
    await render(<Reader />);
    clock.mockRestore();
    expect(held()).toHaveTextContent('none');
  });
  it('leaves nothing behind once it was used', async () => {
    await act(async () => {
      setPendingInvite(CODE);
      setPendingInvite(null);
      await tick();
      await restorePendingInvite();
    });
    expect(mockKeychain.has(KEY)).toBe(false);
  });
  it('is not left for the next person after signing out', async () => {
    t.auth.user = { id: ANA, email: 'ana@example.test' };
    await t.runtime.refresh();
    await render(<Held />);
    await act(async () => setPendingInvite(CODE));
    await settle();
    expect(held()).toHaveTextContent(CODE);
    await act(async () => t.runtime.leave());
    await settle();
    expect(held()).toHaveTextContent('none');
    expect(mockKeychain.has(KEY)).toBe(false);
  });
});
