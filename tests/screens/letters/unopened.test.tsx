/** The dots that say "something here is unopened": when they are there, when they go, and what never makes one. */
import { comeBack, params, router } from './natives';

import { act, fireEvent, screen, within } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import TabsLayout from '@/app/(tabs)/_layout';
import Archive from '@/app/(tabs)/archive';
import Notes from '@/app/(tabs)/index';
import Questions from '@/app/(tabs)/questions';
import LetterScreen from '@/app/letter/[id]';
import { actions } from '@/data';
import type { Connection, Letter } from '@/domain/types';
import { setAppForTests } from '@/state/app';

import { ANA, BEN, CAM, makeAccount, makeLetter, tick } from '../../data/helpers';
import { show } from '../people/render';

jest.mock('expo-router/js-tabs', () => {
  const Tabs = ({ tabBar }: { tabBar: (props: object) => ReactNode }) =>
    tabBar({ state: { index: 0, routes: [{ key: 'index', name: 'index' }] }, emitter: { emit: () => ({}) }, navigateToTab: () => undefined });
  return { Tabs: Object.assign(Tabs, { Screen: () => null }) };
});

const OPENED = '2026-12-05T00:00:00Z';
const ANSWER = { body: 'By the lake', stationery: 'cloud', answered_at: OPENED } as const;
const note = (patch: Partial<Letter> = {}) => makeLetter({ body: 'Marmalade', ...patch });
const question = (patch: Partial<Letter> = {}) => makeLetter({ kind: 'question', body: 'Where to?', ...patch });
const answered = (patch: Partial<Letter> = {}) => question({ mine: true, answer: ANSWER, ...patch });

afterEach(() => {
  router.push.mockClear();
  for (const key of Object.keys(params)) delete params[key];
  setAppForTests(null);
});
const settle = () => act(async () => tick(40));

/** The bar and the pages beside each other, and the page of one letter if there is an id for it. */
async function open(letters: Letter[], { account = {}, reading }: { account?: object; reading?: Letter } = {}) {
  if (reading) params.id = reading.id;
  const [ben] = makeAccount(ANA).connections;
  const connections: Connection[] = [ben!, { ...ben!, id: 'conn-cam', user_id: CAM, display_name: 'Cam' }];
  const t = await show(
    <>
      <View testID="bar"><TabsLayout /></View>
      <View testID="notes"><Notes /></View><View testID="questions"><Questions /></View><View testID="archive"><Archive /></View>
      {reading ? <View testID="letter page"><LetterScreen /></View> : null}
    </>,
    { account: { connections, ...account } },
  );
  const deliver = async (more: Letter[]) => {
    await act(async () => {
      for (const letter of more) t.server.put(ANA, letter);
      await t.runtime.scope().sync({ fresh: true });
    });
    await settle();
  };
  await deliver(letters);
  const letterOnServer = (id: string) => t.server.mailboxes.get(ANA)!.letters.get(id)!;
  return { t, deliver, letterOnServer };
}

const names = (where: string, role: 'tab' | 'radio') => within(screen.getByTestId(where)).getAllByRole(role).map((node) => String(node.props.accessibilityLabel));
/** Everything that has a dot, in the words of a screen reader. The dots that are drawn must be as many. */
function dots(): string[] {
  const spoken = [...names('bar', 'tab'), ...names('questions', 'radio').filter((name) => /^(For you|Asked|Answered)/.test(name))].filter((name) => /unopened/.test(name));
  expect(screen.queryAllByTestId('dot')).toHaveLength(spoken.length);
  return spoken;
}
const NOTES = 'Notes, unopened note inside';
const FOR_YOU = ['Questions, unopened question inside', 'For you, unopened question inside'];
const ANSWERED = ['Questions, unopened answer inside', 'Answered, unopened answer inside'];
const press = async (where: string, name: string | RegExp, role: 'button' | 'radio' = 'button') => {
  await fireEvent.press(within(screen.getByTestId(where)).getByRole(role, { name }));
  await settle();
};

it('there is none for an empty mailbox, for what one sent, for drafts and for what was opened', async () => {
  const { t } = await open([]);
  expect(dots()).toEqual([]);
  await act(async () => t.runtime.scope().moveDraft('note', 'note', { kind: 'note', connectionId: null, letterId: null, body: 'Begun', style: {} }));
  await act(async () => {
    for (const letter of [
      note({ mine: true }), question({ mine: true }), note({ opened_at: OPENED }), question({ opened_at: OPENED }),
      question({ opened_at: OPENED, answer: ANSWER }), answered({ opened_at: OPENED }),
    ]) t.server.put(ANA, letter);
    await t.runtime.scope().sync({ fresh: true });
  });
  await settle();
  expect(dots()).toEqual([]);
});

it.each([
  ['a note', note(), [NOTES]], ['a question', question(), FOR_YOU], ['an answer', answered(), ANSWERED],
  ['an answer to a question that was put away', answered({ archived: true }), ANSWERED],
])('%s that comes makes its own dots and no other', async (_, letter, expected) => {
  const { deliver } = await open([]);
  await deliver([letter]);
  expect(dots()).toEqual(expected);
});

it('says both on Questions when a question and an answer are there, and never how many', async () => {
  await open([...Array.from({ length: 12 }, () => question()), answered(), answered()]);
  expect(dots()).toEqual(['Questions, unopened question and answer inside', FOR_YOU[1], ANSWERED[1]]);
  expect(dots().join()).not.toMatch(/\d/);
});

it.each([
  ['a note', note(), 'Note from Ben. Sealed.'], ['a question', question(), 'Question from Ben. Sealed.'], ['an answer', answered(), 'Answer from Ben. Sealed.'],
  ['an answer to a question that was put away', answered({ archived: true }), 'Answer from Ben. Sealed.'],
])('%s: looking at lists and at the sealed envelope changes nothing; opening it takes the dots away', async (_, letter, seal) => {
  const { t, letterOnServer } = await open([letter], { reading: letter });
  const before = dots();
  expect(before.length).toBeGreaterThan(0);
  for (const tab of [/^Asked/, /^Answered/, /^For you/]) await press('questions', tab, 'radio');
  await press('archive', 'All correspondence', 'radio');
  await act(async () => t.runtime.scope().sync({ fresh: true }));
  await settle();
  expect(dots()).toEqual(before);
  expect(letterOnServer(letter.id).opened_at).toBeNull();
  expect(t.server.count('set_letter_state')).toBe(0);

  await press('letter page', seal);
  expect(dots()).toEqual([]);
  expect(letterOnServer(letter.id).opened_at).toBeTruthy();
});

it('a question that was opened but not answered stays read, also when it is kept for later', async () => {
  const letter = question();
  const { letterOnServer } = await open([letter], { reading: letter });
  await press('letter page', 'Question from Ben. Sealed.');
  expect(dots()).toEqual([]);
  await press('letter page', 'Keep for later');
  expect(letterOnServer(letter.id)).toMatchObject({ later: true, answer: null });
  expect(dots()).toEqual([]);
});

it('what was put away unopened makes no dot on a page where it is not; an answer does', async () => {
  const { t } = await open([note({ archived: true }), question({ archived: true })]);
  expect(dots()).toEqual([]);
  const away = note();
  await act(async () => {
    t.server.put(ANA, away);
    await t.runtime.scope().sync({ fresh: true });
  });
  await settle();
  expect(dots()).toEqual([NOTES]);
  const put = (archived: boolean) => act(async () => t.runtime.scope().patch((o) => o.setLetterState(away.id, { archived })));
  await put(true);
  await settle();
  expect(dots()).toEqual([]);
  await put(false);
  await settle();
  expect(dots()).toEqual([NOTES]);
});

it('people who are quiet or blocked make none, and it follows when that changes', async () => {
  const all = (other_id: string) => [note({ other_id }), question({ other_id }), answered({ other_id })];
  const { t } = await open(all(CAM));
  expect(dots()).toHaveLength(4);
  await act(async () => actions.setConnectionPrefs('conn-cam', { muted: true }));
  await settle();
  expect(dots()).toEqual([]);
  // The sealed answer is still there, as an envelope of its own.
  await press('questions', /^Answered/, 'radio');
  expect(within(screen.getByTestId('questions')).getByRole('button', { name: /^An answer from Cam/ })).toBeOnTheScreen();
  await act(async () => actions.setConnectionPrefs('conn-cam', { muted: false }));
  await settle();
  expect(dots()).toHaveLength(4);

  const block = (blocked: object[]) => act(async () => {
    Object.assign(t.server.mailboxes.get(ANA)!.account, { blocked });
    await t.runtime.scope().sync({ fresh: true });
  });
  await block([{ user_id: CAM, display_name: 'Cam', avatar: 'fox', blocked_at: OPENED }]);
  await settle();
  expect(dots()).toEqual([]);
  await block([]);
  await settle();
  expect(dots()).toHaveLength(4);
});

it('one old letter far below the first page is enough, whatever the lists show', async () => {
  const old = '2025-01-01T10:00:00Z';
  const many = (make: (patch: Partial<Letter>) => Letter) => Array.from({ length: 70 }, () => make({ opened_at: OPENED, other_id: CAM }));
  await open([...many(note), ...many(question), ...many(answered), note({ sent_at: old }), question({ sent_at: old }), answered({ sent_at: old })]);
  expect(dots()).toHaveLength(4);
  await press('notes', 'Cam', 'radio');
  await press('questions', 'Asked', 'radio');
  await fireEvent.press(within(screen.getByTestId('questions')).getByRole('radio', { name: /^For you/ }));
  await fireEvent.press(within(screen.getByTestId('questions')).getByRole('checkbox', { name: 'Kept for later' }));
  await settle();
  expect(dots()).toHaveLength(4);
});

it('another account on this phone has dots of its own', async () => {
  const { t } = await open([note(), question(), answered()]);
  expect(dots()).toHaveLength(4);
  t.server.put(BEN, question({ other_id: ANA }));
  await act(async () => {
    t.auth.signIn({ id: BEN, email: 'ben@example.test' });
    await tick(60);
    await t.runtime.scope().sync({ fresh: true });
  });
  await settle();
  expect(t.state().session.userId).toBe(BEN);
  expect(dots()).toEqual(FOR_YOU);
});

it('is small, at the upper right of the icon, and does not move', async () => {
  await open([note()]);
  const [dot] = screen.getAllByTestId('dot');
  const style = StyleSheet.flatten(dot!.props.style);
  const drawn = Number(style.width) - 2 * Number(style.borderWidth);
  expect(drawn).toBeGreaterThanOrEqual(6);
  expect(drawn).toBeLessThanOrEqual(8);
  expect(style).toMatchObject({ position: 'absolute', top: expect.any(Number), right: expect.any(Number) });
  expect(dot!.props.children).toBeUndefined();
  const { opacity, transform } = style;
  expect([opacity, transform]).toEqual([undefined, undefined]);
});

describe('Answered', () => {
  const list = () => within(screen.getByTestId('questions')).queryAllByRole('button', { name: /^(An answer|A question)/ }).map((node) => String(node.props.accessibilityLabel));

  it('shows a sealed answer once, with who and what one asked, and nothing of the answer', async () => {
    await open([answered({ body: 'Where shall we go?' }), question({ opened_at: OPENED, body: 'Tea?', answer: { ...ANSWER, body: 'Yes, please' } })]);
    expect(list()).toEqual([]); // nothing of it under "For you"
    await press('questions', 'Asked', 'radio');
    expect(list()).toEqual([]);
    await press('questions', /^Answered/, 'radio');
    expect(list()).toEqual([
      expect.stringMatching(/^An answer from Ben, You asked: Where shall we go\?, .*Sealed$/), expect.stringMatching(/^A question from Ben, .*Tea\?/),
    ]);
    const page = within(screen.getByTestId('questions'));
    expect(page.getByText('Where shall we go?')).toBeOnTheScreen();
    expect(page.queryByText(/By the lake/)).toBeNull();
    expect(page.queryByText('An answer is here')).toBeNull();
  });

  it('turns into question and answer together in the same place, and takes its place by date when one comes back to the list', async () => {
    const [mine, theirs] = [answered({ sent_at: '2026-11-01T10:00:00Z' }), question({ opened_at: OPENED, body: 'Tea?', answer: ANSWER, sent_at: '2026-11-20T10:00:00Z' })];
    await open([mine, theirs], { reading: mine });
    await press('questions', /^Answered/, 'radio');
    expect(list()).toEqual([expect.stringMatching(/^An answer from Ben/), expect.stringMatching(/^A question from Ben/)]);
    await press('letter page', 'Answer from Ben. Sealed.');
    expect(list()).toEqual([expect.stringMatching(/^A question for Ben, .*Where to\?/), expect.stringMatching(/^A question from Ben/)]);
    expect(within(screen.getByTestId('questions')).getAllByText('By the lake')).toHaveLength(2);
    await press('questions', 'Asked', 'radio');
    await press('questions', 'Answered', 'radio');
    expect(list()).toEqual([expect.stringMatching(/^A question from Ben/), expect.stringMatching(/^A question for Ben/)]);
  });

  it('coming back from the letter finds it where it was; the next visit puts it by date', async () => {
    const [mine, theirs] = [answered({ sent_at: '2026-11-01T10:00:00Z' }), question({ opened_at: OPENED, body: 'Tea?', answer: ANSWER, sent_at: '2026-11-20T10:00:00Z' })];
    await open([mine, theirs], { reading: mine });
    await press('questions', /^Answered/, 'radio');
    await press('questions', /^An answer from Ben/);
    expect(router.push).toHaveBeenCalledTimes(1);
    await press('letter page', 'Answer from Ben. Sealed.');
    const visit = async () => {
      await act(async () => comeBack());
      await settle();
    };
    await visit();
    expect(list()).toEqual([expect.stringMatching(/^A question for Ben/), expect.stringMatching(/^A question from Ben/)]);
    await visit();
    expect(list()).toEqual([expect.stringMatching(/^A question from Ben/), expect.stringMatching(/^A question for Ben/)]);
  });
});
