import { params, router } from './natives';

import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';

import Answer from '@/app/answer/[id]';
import LetterScreen from '@/app/letter/[id]';
import Sent from '@/app/sent';
import type { Letter } from '@/domain/types';
import { setAppForTests } from '@/state/app';

import { ANA, makeLetter, tick } from '../../data/helpers';
import { show } from '../people/render';
import { said, tapTwice } from '../start/render';

const press = (name: string | RegExp) => fireEvent.press(screen.getByRole('button', { name }));
const everything = said;
const OPENED = '2026-12-05T00:00:00Z';

async function open(screenElement: React.ReactElement, letter: Letter) {
  params.id = letter.id;
  const t = await show(screenElement);
  await act(async () => {
    t.server.put(ANA, letter);
    await t.runtime.scope().sync();
    await tick(20);
  });
  return t;
}
beforeEach(() => jest.clearAllMocks());
afterEach(() => setAppForTests(null));

describe('a sent letter', () => {
  it.each(['note', 'question'] as const)('says nothing about what happened to a %s', async (kind) => {
    const letter = makeLetter({ kind, mine: true, body: 'For you' });
    await open(<LetterScreen />, letter);
    expect(screen.getByText('For you')).toBeOnTheScreen();
    expect(everything()).not.toMatch(/opened|seen|\bread\b|unread|deliver|waiting|sealed|yet|no answer|unanswered/i);
    screen.unmount();
    await open(<Sent />, letter);
    expect(await screen.findByText('For you')).toBeOnTheScreen();
    expect(everything()).not.toMatch(/opened|seen|unread|deliver|waiting|sealed|yet|no answer|unanswered/i);
  });
});

describe('a received letter', () => {
  it('stays closed until it is tapped', async () => {
    const letter = makeLetter({ body: 'A secret' });
    const t = await open(<LetterScreen />, letter);
    expect(everything()).not.toContain('A secret');
    expect(t.server.count('set_letter_state')).toBe(0);
    await press('Note from Ben. Sealed.');
    expect(await screen.findByText('A secret')).toBeOnTheScreen();
    await waitFor(() => expect(t.server.mailboxes.get(ANA)?.letters.get(letter.id)?.opened_at).toBeTruthy());
  });
  it('explains that deleting only removes the own copy', async () => {
    const t = await open(<LetterScreen />, makeLetter({ opened_at: OPENED }));
    await press('More');
    await press('Delete my copy');
    expect(screen.getByText(/doesn’t touch the copy Ben may have/)).toBeOnTheScreen();
    expect(router.back).not.toHaveBeenCalled();
    await press('Delete my copy');
    await waitFor(() => expect(router.back).toHaveBeenCalled());
    await waitFor(() => expect(t.server.calls.some((c) => (c.args.p_patch as { deleted?: boolean } | undefined)?.deleted)).toBe(true));
  });
});

describe('an answer', () => {
  const WORDS = 'The lake, early.';
  const question = () => makeLetter({ kind: 'question', body: 'Where to?', opened_at: OPENED });
  const write = async () => {
    await fireEvent.changeText(await screen.findByLabelText('Your answer'), WORDS);
    await press('Send my answer');
  };
  it('is sent once when "Send" is tapped twice', async () => {
    const t = await open(<Answer />, question());
    await write();
    const release = t.server.hold('send_answer');
    await tapTwice('Send to Ben');
    await act(async () => tick(20));
    expect(t.server.count('send_answer')).toBe(1);
    expect(router.back).not.toHaveBeenCalled();
    await act(async () => {
      release();
      await tick(20);
    });
    await waitFor(() => expect(router.back).toHaveBeenCalledTimes(1));
    expect(screen.getByText('Tucked away for Ben.')).toBeOnTheScreen();
  });
  it('stays on the screen when it is refused', async () => {
    const t = await open(<Answer />, question());
    await write();
    t.server.failNext('send_answer', 'not_connected');
    await press('Send to Ben');
    await act(async () => tick(600));
    expect(router.back).not.toHaveBeenCalled();
    expect(screen.queryByText(/Tucked away/)).toBeNull();
    expect(screen.getByLabelText('Your answer').props.value).toBe(WORDS);
    expect(await t.runtime.scope().drafts()).toMatchObject([{ kind: 'answer', body: WORDS }]);
  });
});
