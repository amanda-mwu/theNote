/** What is chosen for one person is saved, and only for them. */
import { params } from './natives';

import { act, fireEvent, screen } from '@testing-library/react-native';

import JustForYouScreen from '@/app/just-for-you/[id]';
import { setAppForTests } from '@/state/app';

import { ANA, BEN, tick } from '../../data/helpers';
import { press, show } from './render';

beforeEach(() => {
  params.id = BEN;
});
afterEach(() => {
  delete params.id;
  setAppForTests(null);
});
const settle = () => act(async () => tick(30));

it('explains the color behind a question mark: one tap shows it, the next one hides it', async () => {
  await show(<JustForYouScreen />);
  const mark = () => screen.getByRole('button', { name: 'What is “Color” for?' });
  const words = () => screen.queryByText('A ring around their picture, so you find them faster. Only you see it.');
  expect(words()).toBeNull();
  expect(mark()).toBeCollapsed();
  await fireEvent.press(mark());
  expect(words()).toBeOnTheScreen();
  expect(mark()).toBeExpanded();
  await fireEvent.press(mark());
  expect(words()).toBeNull();
});

it('saves paper, color and favorite, and can take paper and color back', async () => {
  const t = await show(<JustForYouScreen />);
  const saved = () => t.server.mailboxes.get(ANA)!.account.connections[0];
  const choose = async (name: string) => {
    await fireEvent.press(screen.getByRole('radio', { name }));
    await settle();
    expect(screen.getByRole('radio', { name })).toBeChecked();
  };
  expect(screen.getByRole('radio', { name: 'My usual paper' })).toBeChecked();
  await choose('Midnight');
  await choose('Sage');
  await fireEvent.press(screen.getByRole('switch', { name: 'Favorite' }));
  await settle();
  expect(screen.getByRole('switch', { name: 'Favorite' })).toBeChecked();
  expect(saved()).toMatchObject({ stationery: 'midnight', color: 'sage', favorite: true });
  expect(t.server.calls.filter((c) => c.name === 'set_connection_prefs').every((c) => c.args.p_id === 'conn-ben')).toBe(true);

  await choose('My usual paper');
  await press('No color');
  await settle();
  expect(screen.getByRole('radio', { name: 'Sage' })).not.toBeChecked();
  expect(saved()).toMatchObject({ stationery: null, color: null, favorite: true });
});
