import { holdAnimations, params, router } from './natives';

import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';

import Answer from '@/app/answer/[id]';
import LetterScreen from '@/app/letter/[id]';
import Sent from '@/app/sent';
import { actions } from '@/data';
import { AppError, ERROR_TEXT } from '@/domain/errors';
import type { Letter } from '@/domain/types';
import { setAppForTests } from '@/state/app';

import { ANA, makeLetter, tick } from '../../data/helpers';
import { press, show } from '../people/render';
import { said, takesTouch, tapTwice } from '../start/render';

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
    expect(said()).not.toMatch(/opened|seen|\bread\b|unread|deliver|waiting|sealed|yet|no answer|unanswered/i);
    await screen.unmount();
    await open(<Sent />, letter);
    expect(await screen.findByText('For you')).toBeOnTheScreen();
    expect(said()).not.toMatch(/opened|seen|unread|deliver|waiting|sealed|yet|no answer|unanswered/i);
  });
});

describe('a received letter', () => {
  it.each(['note', 'question'] as const)('says on its page that it is a %s', async (kind) => {
    await open(<LetterScreen />, makeLetter({ kind }));
    expect(screen.getByText(`A ${kind}. Tap to open, whenever you like.`)).toBeOnTheScreen();
  });
  it('stays closed until it is tapped', async () => {
    const letter = makeLetter({ body: 'A secret' });
    const t = await open(<LetterScreen />, letter);
    expect(said()).not.toContain('A secret');
    expect(t.server.count('set_letter_state')).toBe(0);
    await press('Note from Ben. Sealed.');
    expect(await screen.findByText('A secret')).toBeOnTheScreen();
    await waitFor(() => expect(t.server.mailboxes.get(ANA)?.letters.get(letter.id)?.opened_at).toBeTruthy());
  });
  it('goes on opening after it was marked as opened', async () => {
    const letter = makeLetter({ body: 'A secret' });
    const t = await open(<LetterScreen />, letter);
    const end = holdAnimations();
    await press('Note from Ben. Sealed.');
    await waitFor(() => expect(t.server.mailboxes.get(ANA)?.letters.get(letter.id)?.opened_at).toBeTruthy());
    await act(async () => tick(30));
    expect(screen.getByRole('button', { name: 'Note from Ben. Sealed.' })).toBeOnTheScreen();
    expect(screen.queryByText('A secret', { includeHiddenElements: false })).toBeNull();
    await act(async () => end());
    expect(screen.getByText('A secret', { includeHiddenElements: false })).toBeOnTheScreen();
  });
  it('says so when putting it away fails', async () => {
    await open(<LetterScreen />, makeLetter({ opened_at: OPENED }));
    const save = jest.spyOn(actions, 'setLetterState').mockRejectedValueOnce(new AppError('not_found'));
    await press('Put away');
    expect(await screen.findByText(ERROR_TEXT.not_found)).toBeOnTheScreen();
    expect(router.back).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(/^Put away\. You/)).toBeNull();
    save.mockRestore();
  });
  it('says so when "Undo" fails', async () => {
    await open(<LetterScreen />, makeLetter({ opened_at: OPENED }));
    await press('Put away');
    await screen.findByRole('button', { name: 'Undo' });
    const undo = jest.spyOn(actions, 'setLetterState').mockRejectedValueOnce(new AppError('not_found'));
    await press('Undo');
    expect(await screen.findByText(ERROR_TEXT.not_found)).toBeOnTheScreen();
    undo.mockRestore();
  });
  it('is put away with one button, and says so only after leaving', async () => {
    const letter = makeLetter({ opened_at: OPENED });
    const t = await open(<LetterScreen />, letter);
    const archived = () => t.server.mailboxes.get(ANA)?.letters.get(letter.id)?.archived;
    await press('Put away');
    await waitFor(() => expect(router.back).toHaveBeenCalledTimes(1));
    expect(await screen.findByText('Put away. You’ll find it in the Archive.')).toBeOnTheScreen();
    await waitFor(() => expect(archived()).toBe(true));
    await press('Undo');
    await waitFor(() => expect(archived()).toBe(false));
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
  it('cannot be written while the question is sealed: a link leads to its envelope', async () => {
    const letter = makeLetter({ kind: 'question', body: 'Where to?' });
    await open(<Answer />, letter);
    expect(said()).not.toContain('Where to?');
    expect(router.replace).toHaveBeenCalledWith(`/letter/${letter.id}`);
  });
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
    expect(await screen.findByText('Tucked away for Ben.')).toBeOnTheScreen();
    expect(router.back).not.toHaveBeenCalled();
    await press('Done');
    expect(router.back).toHaveBeenCalledTimes(1);
  });
  it('lets the dialog close over the sending page and takes no more taps in it', async () => {
    await open(<Answer />, question());
    await write();
    const end = holdAnimations();
    const still = screen.getByRole('button', { name: 'Send to Ben' });
    expect(takesTouch(still)).toBe(true);
    await press('Send to Ben');
    expect(screen.queryByLabelText('Your answer')).toBeNull(); // the page behind it has changed
    expect(screen.getByRole('button', { name: 'Send to Ben' })).toBe(still);
    expect(takesTouch(still)).toBe(false);
    await act(async () => end());
    expect(screen.queryByRole('button', { name: 'Send to Ben' })).toBeNull();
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
