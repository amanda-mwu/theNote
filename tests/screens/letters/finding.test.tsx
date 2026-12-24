/** Notes, Questions and Archive: finding a letter, putting it away, and what stands there when nothing can be shown. */
import { comeBack, params, router } from './natives';

import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';

import Archive from '@/app/(tabs)/archive';
import Notes from '@/app/(tabs)/index';
import Questions from '@/app/(tabs)/questions';
import LetterScreen from '@/app/letter/[id]';
import { AppError, ERROR_TEXT, type ErrorCode } from '@/domain/errors';
import type { Letter } from '@/domain/types';
import { setAppForTests } from '@/state/app';

import { ANA, BEN, CAM, makeAccount, makeLetter, tick } from '../../data/helpers';
import { press, show } from '../people/render';

const OPENED = '2026-12-05T00:00:00Z';
const settle = () => act(async () => tick(50));
type Shown = Awaited<ReturnType<typeof show>>;

beforeEach(() => jest.clearAllMocks());
afterEach(() => {
  for (const key of Object.keys(params)) delete params[key];
  setAppForTests(null);
});
const deliver = (t: Shown, ...letters: Letter[]) => act(async () => {
  for (const letter of letters) t.server.put(ANA, letter);
  await t.runtime.scope().sync();
  await tick(30);
});
const choose = async (name: string) => {
  await fireEvent.press(screen.getByRole('radio', { name }));
  await settle();
};
const card = (name: RegExp) => screen.queryByRole('button', { name });

describe('Notes when the server gives no letters', () => {
  /** Asking for letters fails with `code` for as long as there is one. */
  const failing = (code: ErrorCode | null) => {
    const server = { code };
    const sync_letters = (_args: unknown, reply: unknown) => {
      if (server.code) throw new AppError(server.code);
      return reply;
    };
    return { server, options: { replies: { sync_letters } } };
  };

  it.each([
    ['offline', 'offline', 'You are offline. Letters will be sent when you are back.'],
    ['a server error', 'unknown', 'We couldn’t check for new letters just now. Everything here is from your last visit.'],
  ] as const)('keeps the letters it has below a banner: %s', async (_name, code, banner) => {
    const { server, options } = failing(null);
    const t = await show(<Notes />, options);
    await deliver(t, makeLetter());
    expect(screen.queryByText(banner)).toBeNull();
    server.code = code;
    await deliver(t);
    expect(screen.getByText(banner)).toBeOnTheScreen();
    expect(card(/Ben.*Sealed/)).toBeOnTheScreen();
    server.code = null;
    if (code === 'offline') await deliver(t);
    else await press('Try again');
    await settle();
    expect(screen.queryByText(banner)).toBeNull();
  });

  it.each([
    ['offline', 'offline', 'No connection just now', 'Your letters will arrive when you’re connected again.'],
    ['a server error', 'unknown', 'Your letters aren’t here yet', ERROR_TEXT.unknown],
  ] as const)('says why there is nothing yet, and can try again: %s', async (_name, code, title, message) => {
    const { server, options } = failing(code);
    const t = await show(<Notes />, options);
    expect(screen.getByText(title)).toBeOnTheScreen();
    expect(screen.getByText(message)).toBeOnTheScreen();
    expect(screen.queryByText('A little space for someone to surprise you.')).toBeNull();
    t.server.put(ANA, makeLetter());
    server.code = null;
    await press('Try again');
    await settle();
    expect(screen.queryByText(title)).toBeNull();
    expect(card(/Ben.*Sealed/)).toBeOnTheScreen();
  });
});

it('Notes shows the notes of one person, or of everyone', async () => {
  const [ben] = makeAccount(ANA).connections;
  const cam = { ...ben!, id: 'conn-cam', user_id: CAM, display_name: 'Cam' };
  const t = await show(<Notes />, { account: { connections: [ben!, cam] } });
  await deliver(t, makeLetter({ other_id: BEN }), makeLetter({ other_id: CAM }));
  await choose('Cam');
  expect(screen.getByRole('radio', { name: 'Cam' })).toBeChecked();
  expect(card(/from Cam/)).toBeOnTheScreen();
  expect(card(/from Ben/)).toBeNull();
  await choose('Everyone');
  expect(card(/from Cam/)).toBeOnTheScreen();
  expect(card(/from Ben/)).toBeOnTheScreen();
});

it('Questions keeps those for me, those I asked and the answered ones apart', async () => {
  const answer = { body: 'By the lake', stationery: 'cloud', answered_at: OPENED } as const;
  const t = await show(<Questions />);
  await deliver(
    t,
    makeLetter({ kind: 'question', body: 'For me?', opened_at: OPENED }),
    makeLetter({ kind: 'question', body: 'From me?', mine: true }),
    makeLetter({ kind: 'question', body: 'Answered?', mine: true, answer, opened_at: OPENED }),
    makeLetter({ body: 'Not a question', opened_at: OPENED }),
  );
  const listed = () => ['For me?', 'From me?', 'Answered?', 'Not a question'].filter((words) => screen.queryByText(words));
  expect(listed()).toEqual(['For me?']);
  await choose('Asked');
  expect(listed()).toContain('From me?');
  expect(listed()).not.toContain('For me?');
  await choose('Answered');
  expect(listed()).toEqual(['Answered?']);
  expect(screen.getByText('By the lake')).toBeOnTheScreen();
});

describe('Archive', () => {
  const search = async (words: string) => {
    await fireEvent.changeText(screen.getByLabelText('Search'), words);
    await settle();
  };
  const found = () => ['Marmalade toast', 'Rainy walk'].filter((words) => card(new RegExp(words)));

  it('says that nothing matches, and one button brings everything back', async () => {
    const t = await show(<Archive />);
    await choose('All correspondence');
    await deliver(t, makeLetter({ body: 'Marmalade toast', opened_at: OPENED }), makeLetter({ body: 'Rainy walk', mine: true }));
    expect(found()).toHaveLength(2);
    await choose('Favorites');
    await search('zeppelin');
    expect(screen.getByText('Nothing matches')).toBeOnTheScreen();
    expect(found()).toEqual([]);
    await press('Clear search and filters');
    await settle();
    expect(found()).toHaveLength(2);
    expect(screen.getByLabelText('Search').props.value).toBe('');
  });

  it('opens a letter that was found, and keeps search and results for the way back', async () => {
    const letter = makeLetter({ body: 'Marmalade toast', opened_at: OPENED });
    const t = await show(<Archive />);
    await choose('All correspondence');
    await deliver(t, letter, makeLetter({ body: 'Rainy walk', opened_at: OPENED }));
    await search('marmalade');
    await press(/Marmalade toast/);
    expect(router.push).toHaveBeenCalledWith(`/letter/${letter.id}`);
    await act(async () => comeBack());
    await settle();
    expect(screen.getByLabelText('Search').props.value).toBe('marmalade');
    expect(found()).toEqual(['Marmalade toast']);
  });
});

describe('the menu of a letter', () => {
  const open = async (letter: Letter) => {
    params.id = letter.id;
    const t = await show(<LetterScreen />);
    await deliver(t, letter);
    await settle();
    await press('More');
    return () => t.server.mailboxes.get(ANA)!.letters.get(letter.id)!.archived;
  };

  it.each([
    ['a note', { kind: 'note' }, 'It’s back in Notes.'],
    ['a question', { kind: 'question' }, 'It’s back in Questions.'],
    ['a question one asked', { kind: 'question', mine: true }, 'It’s back in Questions.'],
    ['a note one sent', { kind: 'note', mine: true }, 'It’s not put away any more.'],
  ] as const)('takes %s out of the archive again, and says where it is', async (_what, patch, words) => {
    const archived = await open(makeLetter({ body: 'Rainy walk', opened_at: OPENED, archived: true, ...patch }));
    expect(screen.queryByRole('button', { name: /^Put away/ })).toBeNull();
    await press(/^Take it out again/);
    expect(await screen.findByText(words)).toBeOnTheScreen();
    await waitFor(() => expect(archived()).toBe(false));
  });

  it('puts a question away, and "Undo" takes it out', async () => {
    const archived = await open(makeLetter({ kind: 'question', body: 'Where to?', opened_at: OPENED }));
    await press(/^Put away/);
    expect(await screen.findByText('Put away. You’ll find it in the Archive.')).toBeOnTheScreen();
    await waitFor(() => expect(archived()).toBe(true));
    await press('Undo');
    await waitFor(() => expect(archived()).toBe(false));
  });
});
