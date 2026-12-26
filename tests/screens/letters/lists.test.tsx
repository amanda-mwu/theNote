/** What the lists give away, about sealed letters and about the other person, and where answers turn up. */
import { holdAnimations, params } from './natives';

import { act, fireEvent, screen } from '@testing-library/react-native';

import Archive from '@/app/(tabs)/archive';
import Notes from '@/app/(tabs)/index';
import Questions from '@/app/(tabs)/questions';
import LetterScreen from '@/app/letter/[id]';
import { NO_FILTERS, toLetterFilters } from '@/features/archive/filters';
import type { Letter } from '@/domain/types';
import { setAppForTests } from '@/state/app';

import { ANA, BEN, makeAccount, makeLetter, tick } from '../../data/helpers';
import { show } from '../people/render';
import { said } from '../start/render';

const OPENED = '2026-12-05T00:00:00Z';
const ANSWER = { body: 'By the lake', stationery: 'cloud', answered_at: OPENED } as const;
const ABOUT_THEM = /opened|\bseen\b|\bread\b|unread|deliver|sealed|no answer|unanswered|ignored/i;

afterEach(() => {
  for (const key of Object.keys(params)) delete params[key];
  setAppForTests(null);
});
async function open(element: React.ReactElement, ...letters: Letter[]) {
  const t = await show(element);
  await act(async () => {
    for (const letter of letters) t.server.put(ANA, letter);
    await t.runtime.scope().sync();
    await tick(30);
  });
  return t;
}
const settle = () => act(async () => tick(50));
const radio = async (name: string) => {
  await fireEvent.press(screen.getByRole('radio', { name: new RegExp(`^${name}`) }));
  await settle();
};
const all = () => radio('All correspondence');

describe('a sealed letter', () => {
  it.each([['Notes', Notes, 'note'], ['Archive', Archive, 'note'], ['Archive', Archive, 'question'], ['Questions', Questions, 'question']] as const)('shows none of its words on %s', async (name, Page, kind) => {
    await open(<Page />, makeLetter({ kind, body: 'Marmalade secrets?' }));
    if (name === 'Archive') await all();
    expect(said()).toContain('Ben');
    expect(said()).not.toMatch(/marmalade/i);
  });

  it.each(['Put away', 'All correspondence'])('is not found by a word inside it, only by the name: %s', async (view) => {
    const archived = view === 'Put away';
    await open(<Archive />, makeLetter({ body: 'marmalade sealed', archived }), makeLetter({ body: 'marmalade open', opened_at: OPENED, archived }));
    await radio(view);
    await fireEvent.changeText(screen.getByLabelText('Search'), 'marmalade');
    await settle();
    expect(said()).toMatch(/marmalade open/);
    expect(screen.queryByRole('button', { name: /Sealed/ })).toBeNull();
    await fireEvent.changeText(screen.getByLabelText('Search'), 'ben');
    await settle();
    expect(screen.getByRole('button', { name: /Sealed/ })).toBeOnTheScreen();
  });

  it.each(['Put away', 'All correspondence'])('a word only in sealed letters and an unseen answer looks like a word in none: %s', async (view) => {
    const archived = view === 'Put away';
    // More than a page of them: neither a card nor a sign that more is coming may give them away.
    const sealed = Array.from({ length: 40 }, () => makeLetter({ body: 'marmalade', archived }));
    await open(<Archive />, ...sealed, makeLetter({ mine: true, kind: 'question', body: 'Jam?', answer: { ...ANSWER, body: 'marmalade' }, archived }));
    await radio(view);
    const page = async (words: string) => {
      await fireEvent.changeText(screen.getByLabelText('Search'), words);
      await settle();
      await settle();
      return said().replaceAll(words, '');
    };
    const none = await page('zeppelin');
    expect(await page('marmalade')).toBe(none);
    expect(none).toMatch(view === 'Put away' ? /Nothing you put away matches/ : /Nothing matches/);
  });
});

it('tells a note, a question and an answer apart by a sign of their own', async () => {
  await open(
    <><Notes /><Questions /></>, makeLetter({ kind: 'note' }), makeLetter({ kind: 'question' }),
    makeLetter({ mine: true, kind: 'question', answer: ANSWER }),
  );
  interface Node { props: { d?: string; vbWidth?: number }; children: (Node | string)[] | null }
  const inside = (node: Node | string): Node[] => (typeof node === 'string' ? [] : [node, ...(node.children ?? []).flatMap(inside)]);
  /** The lines of the small picture in front of the caption. */
  const sign = async (name: RegExp) => {
    const card = (screen.getByRole('button', { name }) as unknown as { toJSON: () => Node }).toJSON();
    const picture = inside(card).find((node) => node.props.vbWidth === 24);
    return picture && inside(picture).find((node) => node.props.d)?.props.d;
  };
  const signs = [await sign(/^A note from Ben/), await sign(/^A question from Ben/)];
  await radio('Answered');
  signs.push(await sign(/^An answer from Ben/));
  expect(signs).not.toContain(undefined);
  expect(new Set(signs).size).toBe(3);
});

describe('a letter one sent', () => {
  // `opened_at` of an own letter means that oneself looked at the answer. It must not look like news about the reader.
  const own = (patch: Partial<Letter>) => makeLetter({ mine: true, kind: 'question', body: 'Where to?', ...patch });
  it.each([
    ['without an answer', own({})],
    ['with an answer that was looked at', own({ answer: ANSWER, opened_at: OPENED })],
    ['kept as a favorite', own({ favorite: true, opened_at: OPENED })],
  ])('%s says nothing about the reader', async (_name, letter) => {
    await open(<Archive />, letter);
    await all();
    expect(said()).toContain('Where to?');
    expect(said()).not.toMatch(ABOUT_THEM);
  });
});

describe('an answer to one’s question', () => {
  const asked = (patch: Partial<Letter> = {}) => makeLetter({ mine: true, kind: 'question', body: 'Where to?', answer: ANSWER, ...patch });
  const news = () => screen.queryByRole('button', { name: /^An answer from Ben/ });

  it('stands on Questions until it was looked at', async () => {
    const letter = asked();
    const t = await open(<Questions />, letter);
    await radio('Answered');
    expect(news()).toBeOnTheScreen();
    await act(async () => {
      t.server.put(ANA, { ...letter, opened_at: OPENED });
      await t.runtime.scope().sync();
      await tick(30);
    });
    expect(news()).toBeNull();
  });

  it('stays closed on its page until the envelope is tapped', async () => {
    const letter = asked();
    params.id = letter.id;
    const t = await open(<LetterScreen />, letter);
    const openedAt = () => t.server.mailboxes.get(ANA)!.letters.get(letter.id)!.opened_at;
    await settle();
    expect(said()).toContain('Where to?');
    expect(said()).not.toContain(ANSWER.body);
    expect(openedAt()).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Answer from Ben. Sealed.' }));
    await settle();
    expect(screen.getByText(ANSWER.body)).toBeOnTheScreen();
    expect(openedAt()).toBeTruthy();
  });

  it('goes on opening after it was marked as opened', async () => {
    const letter = asked();
    params.id = letter.id;
    const t = await open(<LetterScreen />, letter);
    const end = holdAnimations();
    await fireEvent.press(screen.getByRole('button', { name: 'Answer from Ben. Sealed.' }));
    await settle();
    expect(t.server.mailboxes.get(ANA)!.letters.get(letter.id)!.opened_at).toBeTruthy();
    expect(screen.queryByText(ANSWER.body, { includeHiddenElements: false })).toBeNull();
    await act(async () => end());
    expect(screen.getByText(ANSWER.body, { includeHiddenElements: false })).toBeOnTheScreen();
  });

  it.each([['Archive', Archive], ['Questions', Questions]])('shows none of its words on %s before that', async (name, Page) => {
    await open(<Page />, asked());
    await radio(name === 'Questions' ? 'Answered' : 'All correspondence');
    expect(said()).not.toContain(ANSWER.body);
    expect(said()).not.toContain('Their answer');
    expect(said()).toContain(name === 'Questions' ? 'An answer from' : 'An answer is here');
    expect(said()).toContain('Where to?');
  });

  it('shows its words in the archive after that', async () => {
    await open(<Archive />, asked({ opened_at: OPENED }));
    await all();
    expect(said()).toContain(ANSWER.body);
  });

  it('is announced also when the question had been put away before', async () => {
    await open(<Questions />, asked({ archived: true }));
    await radio('Answered');
    expect(news()).toBeOnTheScreen();
  });
});

it('notes from quiet people stay in their own section on Notes', async () => {
  const [ben] = makeAccount(ANA).connections;
  const t = await show(<Notes />, { account: { connections: [{ ...ben!, muted: true }] } });
  await act(async () => {
    t.server.put(ANA, makeLetter());
    await t.runtime.scope().sync();
    await tick(30);
  });
  expect(screen.queryByRole('button', { name: /Sealed/ })).toBeNull();
  await fireEvent.press(screen.getByRole('button', { name: /Quiet people/ }));
  await settle();
  expect(screen.getByRole('button', { name: /Sealed/ })).toBeOnTheScreen();
});

describe('archive filters', () => {
  it('cover exactly the chosen year, person and kind', () => {
    const filters = toLetterFilters('putAway', 'questions', { ...NO_FILTERS, person: BEN, period: '2026', answered: 'no', direction: 'sent' });
    expect(filters).toEqual({
      kind: 'question', personId: BEN, direction: 'sent', answered: false, archived: true,
      from: new Date(2026, 0, 1).toISOString(), before: new Date(2027, 0, 1).toISOString(),
    });
    expect(toLetterFilters('all', 'notes', { ...NO_FILTERS, answered: 'no' })).toEqual({ kind: 'note' });
    expect(toLetterFilters('all', 'favorites', NO_FILTERS)).toEqual({ favorite: true });
  });
});
