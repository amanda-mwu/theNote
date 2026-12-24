import { holdAnimations, params, router } from './natives';

import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';

import Write from '@/app/write';
import { ERROR_TEXT } from '@/domain/errors';
import { PROMPTS } from '@/domain/prompts';
import { addPrompt } from '@/features/write/compose';
import { setAppForTests } from '@/state/app';

import { BEN, tick } from '../../data/helpers';
import { show } from '../people/render';
import { takesTouch, tapTwice } from '../start/render';

const WORDS = 'You make Mondays better.';
const button = (name: string | RegExp) => screen.getByRole('button', { name });
const press = (name: string | RegExp) => fireEvent.press(button(name));
const drafts = (t: Awaited<ReturnType<typeof show>>) => act(async () => {
  await tick(500); // the text is saved shortly after the last change
  return t.runtime.scope().drafts();
});

beforeEach(() => {
  params.to = BEN;
  jest.clearAllMocks();
});
afterEach(() => {
  for (const key of Object.keys(params)) delete params[key];
  setAppForTests(null);
});

/** Writes the letter and stops at "Send this note to Ben?". */
async function readyToSend(options: Parameters<typeof show>[1] = {}) {
  const t = await show(<Write />, options);
  await fireEvent.changeText(screen.getByLabelText('Your note'), WORDS);
  await press('Choose an envelope');
  await press('Seal and send');
  return t;
}

it('sends once when "Send" is tapped twice, and claims success only when the server has it', async () => {
  const t = await readyToSend();
  const release = t.server.hold('send_letter');
  await tapTwice('Send to Ben');
  await act(async () => tick(20));
  expect(t.server.count('send_letter')).toBe(1);
  expect(screen.queryByText('Tucked away for Ben.')).toBeNull();
  await act(async () => {
    release();
    await tick(20);
  });
  expect(await screen.findByText('Tucked away for Ben.')).toBeOnTheScreen();
  expect(t.server.accepted).toHaveLength(1);
  expect(await drafts(t)).toEqual([]);
});

/** A finger on a button that is taken away is never seen to lift, and the app then ignores the next tap. */
it('lets the dialog close over the sending page and takes no more taps in it', async () => {
  await readyToSend();
  const end = holdAnimations();
  const still = button('Send to Ben');
  expect(takesTouch(still)).toBe(true);
  await press('Send to Ben');
  expect(screen.queryByText('Seal and send')).toBeNull(); // the page behind it has changed
  expect(button('Send to Ben')).toBe(still);
  expect(takesTouch(still)).toBe(false);
  await act(async () => end());
  expect(screen.queryByRole('button', { name: 'Send to Ben' })).toBeNull();
});

it('says that the letter waits when the server cannot be reached', async () => {
  const t = await readyToSend();
  t.server.failNext('send_letter', 'offline', 'offline', 'offline');
  await press('Send to Ben');
  expect(await screen.findByText('Sealed, not sent yet.')).toBeOnTheScreen();
  expect(screen.queryByText(/Tucked away/)).toBeNull();
});

it('keeps the words when the server refuses the letter', async () => {
  const t = await readyToSend();
  t.server.failNext('send_letter', 'not_connected');
  await press('Send to Ben');
  expect(await screen.findByText('This one hasn’t gone out.')).toBeOnTheScreen();
  expect(screen.getByText(new RegExp(ERROR_TEXT.not_connected.slice(0, 20)))).toBeOnTheScreen();
  await press('Change it');
  await waitFor(() => expect(router.replace).toHaveBeenCalled());
  expect(await drafts(t)).toMatchObject([{ kind: 'note', body: WORDS }]);
});

it('saves what was typed when the screen is left', async () => {
  const t = await show(<Write />);
  await fireEvent.changeText(screen.getByLabelText('Your note'), WORDS);
  await press('Close');
  expect(router.back).toHaveBeenCalled();
  expect(await drafts(t)).toMatchObject([{ body: WORDS }]);
});

it('keeps the words when a note becomes a question', async () => {
  const t = await show(<Write />);
  await fireEvent.changeText(screen.getByLabelText('Your note'), WORDS);
  await fireEvent.press(screen.getByRole('radio', { name: 'Question' }));
  expect(screen.getByLabelText('Your question').props.value).toBe(WORDS);
  expect(await drafts(t)).toMatchObject([{ kind: 'question', body: WORDS }]);
});

it('adds an idea below the typed words', async () => {
  params.kind = 'question';
  await show(<Write />);
  await fireEvent.changeText(screen.getByLabelText('Your question'), WORDS);
  await press('Need an idea?');
  const idea = PROMPTS.find((p) => screen.queryByText(p.text))!;
  await fireEvent.press(screen.getByText(idea.text));
  expect(screen.getByLabelText('Your question').props.value).toBe(`${WORDS}\n\n${idea.text}`);
  expect(addPrompt('  ', idea.text)).toBe(idea.text);
});

it('does not send while a guardian has paused sending', async () => {
  const t = await show(<Write />, { band: 'child', account: { guardian: { display_name: 'Mina', sharing_enabled: false } } });
  await fireEvent.changeText(screen.getByLabelText('Your note'), WORDS);
  await press('Choose an envelope');
  await press('Seal and send');
  expect(screen.queryByRole('button', { name: 'Send to Ben' })).toBeNull();
  expect(t.server.count('send_letter')).toBe(0);
});
