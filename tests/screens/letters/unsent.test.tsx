/** Letters that have not gone out: whose they are, and taking the right one back. */
import { params, router } from './natives';

import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';

import Sent from '@/app/sent';
import Write from '@/app/write';
import { setAppForTests } from '@/state/app';

import { ANA, BEN, STYLE, tick } from '../../data/helpers';
import { show } from '../people/render';

const WORDS = 'You make Mondays better.';
const press = (name: string) => fireEvent.press(screen.getByRole('button', { name }));
const settle = (ms = 50) => act(async () => tick(ms));

beforeEach(() => jest.clearAllMocks());
afterEach(() => {
  for (const key of Object.keys(params)) delete params[key];
  setAppForTests(null);
});

/** One note for Ben that stays in the outbox: never tried, or tried without a reply. */
async function unsent(how: 'never tried' | 'no reply') {
  const t = await show(<Sent />);
  await act(async () => {
    if (how === 'never tried') t.runtime.setOnline(false);
    else t.server.failNext('send_letter', 'offline', 'offline', 'offline');
    await t.runtime.scope().sendLetter({ kind: 'note', connectionId: 'conn-ben', body: WORDS, style: STYLE });
    await tick(30);
  });
  expect(await t.runtime.scope().outbox.list()).toHaveLength(1);
  return t;
}

it('shows the name after the two connected again', async () => {
  const t = await unsent('never tried');
  await act(async () => {
    const { connections } = t.server.mailboxes.get(ANA)!.account;
    connections[0] = { ...connections[0]!, id: 'conn-new' };
    t.server.failNext('send_letter', 'not_connected');
    t.runtime.setOnline(true);
    await t.runtime.scope().sync({ fresh: true });
    await tick(30);
  });
  expect(t.state().account?.connections[0]?.id).toBe('conn-new');
  expect(await t.runtime.scope().outbox.list()).toMatchObject([{ status: 'attention' }]);
  expect(screen.getByText('A note for Ben')).toBeOnTheScreen();
  expect(screen.queryByText(/Someone who left/)).toBeNull();
});

it.each([['no reply', true], ['never tried', false]] as const)('after "%s", saying that it may have arrived: %s', async (how, said) => {
  await unsent(how);
  await press('Take it back');
  await waitFor(() => expect(router.push).toHaveBeenCalledWith(expect.stringMatching(/^\/write\?draft=/)));
  expect(screen.queryAllByText(/Ben may already have it/)).toHaveLength(said ? 1 : 0);
});

it('takes back the letter on the screen, not another one with the same words', async () => {
  params.to = BEN;
  const t = await show(<Write />);
  await act(async () => {
    t.server.failNext('send_letter', 'not_allowed');
    await t.runtime.scope().sendLetter({ kind: 'note', connectionId: 'conn-ben', body: WORDS, style: STYLE });
  });
  const [first] = await t.runtime.scope().outbox.list();
  await fireEvent.changeText(screen.getByLabelText('Your note'), WORDS);
  await press('Choose an envelope');
  await press('Seal and send');
  t.server.failNext('send_letter', 'not_allowed');
  await press('Send to Ben');
  await fireEvent.press(await screen.findByRole('button', { name: 'Change it' }));
  await waitFor(() => expect(router.replace).toHaveBeenCalled());
  expect((await t.runtime.scope().outbox.list()).map((i) => i.id)).toEqual([first!.id]);
});

/** A child's letter is not tried again by itself, so the screen offers to change it straight away. */
it('says on the writing screen, too, that a letter taken back may have arrived', async () => {
  params.to = BEN;
  const t = await show(<Write />, { band: 'child' });
  await fireEvent.changeText(screen.getByLabelText('Your note'), WORDS);
  await press('Choose an envelope');
  await press('Seal and send');
  t.server.failNext('send_letter', 'offline');
  await press('Send to Ben');
  await fireEvent.press(await screen.findByRole('button', { name: 'Change it' }));
  expect(await screen.findByText(/Ben may already have it/)).toBeOnTheScreen();
});

it('never leaves the words without a draft while note and question are switched', async () => {
  const t = await show(<Write />);
  await fireEvent.changeText(screen.getByLabelText('Your note'), WORDS);
  await settle(500);
  const seen: number[] = [];
  const stop = t.runtime.store.subscribe(() => void t.runtime.scope().drafts().then((d) => seen.push(d.length)));
  for (const name of ['Question', 'Note', 'Question']) {
    await fireEvent.press(screen.getByRole('radio', { name }));
    await settle(30);
  }
  await settle(600);
  stop();
  expect(seen.length).toBeGreaterThan(0);
  expect(seen.filter((n) => n !== 1)).toEqual([]);
  expect(await t.runtime.scope().drafts()).toMatchObject([{ kind: 'question', body: WORDS }]);
});
