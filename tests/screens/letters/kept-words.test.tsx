/** What someone can do with an answer that can't be sent any more, and finding sealed letters by either name. */
import { params, router } from './natives';

import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import * as Clipboard from 'expo-clipboard';

import Archive from '@/app/(tabs)/archive';
import Answer from '@/app/answer/[id]';
import Drafts from '@/app/drafts';
import Write from '@/app/write';
import type { Letter } from '@/domain/types';
import { setAppForTests } from '@/state/app';

import { ANA, makeAccount, makeLetter, tick } from '../../data/helpers';
import { press, show } from '../people/render';
import { render, said } from '../start/render';

jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn(async () => true) }));

const WORDS = 'The lake, early, with a thermos of tea.';
const settle = (ms = 50) => act(async () => tick(ms));
const question = (patch: Partial<Letter> = {}) => makeLetter({ kind: 'question', body: 'Where to?', opened_at: '2026-12-05T00:00:00Z', ...patch });

beforeEach(() => jest.clearAllMocks());
afterEach(() => {
  for (const key of Object.keys(params)) delete params[key];
  setAppForTests(null);
});

/** Saved words for a question that somebody has answered elsewhere. */
async function kept() {
  const letter = question({ answer: { body: 'Home', stationery: 'cloud', answered_at: '2026-12-19T00:00:00Z' } });
  params.id = letter.id;
  const t = await show(<Drafts />);
  await act(async () => {
    t.server.put(ANA, letter);
    await t.runtime.scope().sync();
    t.runtime.scope().autosave.put(`answer:${letter.id}`, { kind: 'answer', connectionId: null, letterId: letter.id, body: WORDS, style: {} });
    await t.runtime.scope().autosave.flush();
  });
  await screen.unmount();
  await render(<Answer />);
  await settle();
  expect(said()).toContain(WORDS);
  return t;
}

it('can be copied', async () => {
  await kept();
  await press('Copy');
  await waitFor(() => expect(Clipboard.setStringAsync).toHaveBeenCalledWith(WORDS));
});

it('can become a new note, and stay in the drafts until deleted', async () => {
  const t = await kept();
  await press('Start a new note with them');
  const href = router.replace.mock.calls[0]![0] as string;
  params.draft = decodeURIComponent(/draft=([^&]+)/.exec(href)![1]!);
  await screen.unmount();
  await render(<Write />);
  await settle();
  expect(screen.getByLabelText('Your note').props.value).toBe(WORDS);
  expect(screen.getByText('For Ben')).toBeOnTheScreen();
  expect((await t.runtime.scope().drafts()).map((d) => d.kind).sort()).toEqual(['answer', 'note']);
});

it('can be deleted, after a question', async () => {
  const t = await kept();
  await press('Delete');
  expect(await t.runtime.scope().drafts()).toHaveLength(1);
  await fireEvent.press(screen.getAllByRole('button', { name: 'Delete' }).at(-1)!);
  await waitFor(() => expect(router.back).toHaveBeenCalled());
  expect(await t.runtime.scope().drafts()).toEqual([]);
});

it.each([
  ['removed', /isn’t here any more/],
  ['answered elsewhere', /already has an answer/],
] as const)('says why when the question is %s while someone is typing', async (how, reason) => {
  const letter = question();
  params.id = letter.id;
  const t = await show(<Drafts />);
  await act(async () => {
    t.server.put(ANA, letter);
    await t.runtime.scope().sync();
  });
  await screen.unmount();
  await render(<Answer />);
  await settle();
  await fireEvent.changeText(screen.getByLabelText('Your answer'), WORDS);
  expect(screen.queryByText(reason)).toBeNull();
  await act(async () => {
    if (how === 'removed') t.server.drop(ANA, letter.id);
    else t.server.put(ANA, { ...letter, answer: { body: 'Home', stationery: 'cloud', answered_at: '2026-12-19T00:00:00Z' } });
    await t.runtime.scope().sync({ fresh: true });
    await tick(30);
  });
  expect(screen.getByText(reason)).toBeOnTheScreen();
  expect(said()).toContain(WORDS);
});

it('opens each of two drafts for the same question', async () => {
  const letter = question();
  const t = await show(<Drafts />);
  const put = (id: string, body: string) =>
    t.runtime.scope().autosave.put(id, { kind: 'answer', connectionId: null, letterId: letter.id, body, style: {} });
  await act(async () => {
    t.server.put(ANA, letter);
    await t.runtime.scope().sync();
    put(`answer:${letter.id}`, 'The usual one');
    put(`answer:${letter.id}:second`, 'The other one');
    await t.runtime.scope().autosave.flush();
    await tick(30);
  });
  await fireEvent.press(screen.getByText(/The other one/));
  const href = router.push.mock.calls[0]![0] as string;
  Object.assign(params, { id: letter.id, draft: decodeURIComponent(/draft=([^&]+)/.exec(href)![1]!) });
  await screen.unmount();
  await render(<Answer />);
  await settle();
  expect(screen.getByLabelText('Your answer').props.value).toBe('The other one');
});

it.each(['ben', 'sunny', 'ben sunny'])('a sealed letter is found by “%s”, name and nickname alike', async (query) => {
  const [ben] = makeAccount(ANA).connections;
  const t = await show(<Archive />, { account: { connections: [{ ...ben!, nickname: 'Sunny' }] } });
  await fireEvent.press(screen.getByRole('radio', { name: 'All correspondence' }));
  await act(async () => {
    t.server.put(ANA, makeLetter({ body: 'secret' }));
    await t.runtime.scope().sync();
    await tick(30);
  });
  await fireEvent.changeText(screen.getByLabelText('Search'), query);
  await settle();
  expect(screen.getByRole('button', { name: /Sealed/ })).toBeOnTheScreen();
  await fireEvent.changeText(screen.getByLabelText('Search'), 'secret');
  await settle();
  expect(screen.queryByRole('button', { name: /Sealed/ })).toBeNull();
});
