import { AppState, type AppStateStatus } from 'react-native';

import { actions } from '@/data';
import { signOut } from '@/features/start/signOut';

jest.mock('@/data', () => ({ actions: { signOut: jest.fn(async () => undefined) } }));

let system: ((state: AppStateStatus) => void) | null = null;
beforeEach(() => {
  jest.useFakeTimers();
  jest.mocked(actions.signOut).mockClear();
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, listener) => {
    system = listener;
    return { remove: () => { system = null; } } as ReturnType<typeof AppState.addEventListener>;
  });
});
afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});
const wait = (ms: number) => jest.advanceTimersByTimeAsync(ms);

it('waits for the end of a double tap, then signs out once', async () => {
  const done = signOut();
  await wait(290);
  expect(actions.signOut).not.toHaveBeenCalled();
  await wait(10);
  await done;
  expect(actions.signOut).toHaveBeenCalledTimes(1);
  expect(system).toBeNull();
});

it.each<AppStateStatus>(['inactive', 'background'])('does not wait when the app is left (%s): its clocks stand still there', async (state) => {
  const done = signOut();
  system?.('active');
  await wait(0);
  expect(actions.signOut).not.toHaveBeenCalled();
  system?.(state);
  await done; // no time has passed
  await wait(1000);
  expect(actions.signOut).toHaveBeenCalledTimes(1);
  expect(system).toBeNull();
});
