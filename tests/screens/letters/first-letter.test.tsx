/** The letter that waits for someone new, the practice after it, and the order on Notes. */
import { comeBack, params } from './natives';

import { act, fireEvent, screen } from '@testing-library/react-native';
import { AppState } from 'react-native';

import Notes from '@/app/(tabs)/index';
import Practice from '@/app/practice';
import type { Letter } from '@/domain/types';
import { setAppForTests } from '@/state/app';

import { ANA, makeLetter, tick } from '../../data/helpers';
import { press, show } from '../people/render';

afterEach(() => {
  delete params.start;
  setAppForTests(null);
});

it('is opened before anything has to be written, and reaches no server', async () => {
  params.start = 'receive';
  const t = await show(<Practice />, { account: { connections: [] } });
  const before = t.server.calls.length;
  expect(screen.queryByText(/This is how a note arrives/)).toBeNull();
  await press('Note from The Note. Sealed.');
  expect(await screen.findByText(/This is how a note arrives/)).toBeOnTheScreen();
  expect(screen.getByRole('button', { name: 'Add someone' })).toBeOnTheScreen();
  expect(t.server.calls.slice(before).filter((c) => !c.name.startsWith('sync'))).toEqual([]);
  await press('Write a practice letter');
  expect(screen.getByLabelText('Practice note')).toBeOnTheScreen();
});

it('practice still starts with writing otherwise', async () => {
  await show(<Practice />);
  expect(screen.getByLabelText('Practice note')).toBeOnTheScreen();
});

describe('Notes', () => {
  const OPENED = '2026-12-05T00:00:00Z';
  it.each([
    ['only sealed ones', [null], 0],
    ['only opened ones', [OPENED], 0],
    ['both', [null, OPENED], 1],
  ] as const)('with %s says "Already opened" only where it helps', async (_name, states, headings) => {
    const t = await show(<Notes />);
    await act(async () => {
      states.forEach((opened_at, i) => t.server.put(ANA, makeLetter({ opened_at, sent_at: `2026-12-0${8 - i}T09:00:00Z` })));
      await t.runtime.scope().sync();
      await tick(30);
    });
    expect(screen.queryAllByText('Already opened')).toHaveLength(headings);
  });

  it('moves opened letters when the app comes back from the background, not after a mere interruption', async () => {
    const listeners = new Set<(state: string) => void>();
    const { addEventListener } = AppState;
    AppState.addEventListener = (_type, listener) => {
      listeners.add(listener as (state: string) => void);
      return { remove: () => void listeners.delete(listener as (state: string) => void) } as ReturnType<typeof addEventListener>;
    };
    const say = (...states: string[]) => act(async () => {
      for (const state of states) listeners.forEach((listener) => listener(state));
      await tick(30);
    });
    const t = await show(<Notes />);
    const [older, newer] = [makeLetter({ sent_at: '2026-12-07T09:00:00Z' }), makeLetter({ sent_at: '2026-12-08T09:00:00Z' })];
    const sync = (...letters: Letter[]) => act(async () => {
      for (const letter of letters) t.server.put(ANA, letter);
      await t.runtime.scope().sync();
      await tick(30);
    });
    await sync(older, newer);
    await sync({ ...newer, opened_at: OPENED });
    await say('inactive', 'active');
    expect(screen.queryByText('Already opened')).toBeNull();
    await say('inactive', 'background', 'inactive', 'active');
    expect(screen.getByText('Already opened')).toBeOnTheScreen();
    AppState.addEventListener = addEventListener;
  });

  it('leaves a letter in its place after reading it, and moves it when the person comes to Notes again', async () => {
    const t = await show(<Notes />);
    const [older, newer] = [makeLetter({ sent_at: '2026-12-07T09:00:00Z' }), makeLetter({ sent_at: '2026-12-08T09:00:00Z' })];
    const sync = (...letters: Letter[]) => act(async () => {
      for (const letter of letters) t.server.put(ANA, letter);
      await t.runtime.scope().sync();
      await tick(30);
    });
    const back = () => act(async () => {
      comeBack();
      await tick(30);
    });
    const order = () => screen.getAllByRole('button', { name: /^A note from Ben/ }).map((b) => String(b.props.accessibilityLabel).includes('Sealed'));
    await sync(older, newer);
    expect(order()).toEqual([true, true]);

    await fireEvent.press(screen.getAllByRole('button', { name: /^A note from Ben/ })[0]!);
    await sync({ ...newer, opened_at: OPENED });
    await back();
    expect(order()).toEqual([false, true]);
    expect(screen.queryByText('Already opened')).toBeNull();

    await back();
    expect(order()).toEqual([true, false]);
    expect(screen.getByText('Already opened')).toBeOnTheScreen();
  });
});
