/** Where a letter can be found: on Notes, on Questions, in the Archive or under Sent. Every one of them, in every state it can be in. */
import { params, router } from './natives';

import { act, fireEvent, screen, within } from '@testing-library/react-native';
import { useEffect, type ReactNode } from 'react';
import { View } from 'react-native';

import Archive from '@/app/(tabs)/archive';
import Notes from '@/app/(tabs)/index';
import Questions from '@/app/(tabs)/questions';
import LetterScreen from '@/app/letter/[id]';
import Sent from '@/app/sent';
import type { Connection, Letter } from '@/domain/types';
import { putAwayHint } from '@/features/letters/format';
import { usePeople } from '@/features/letters/people';
import { setAppForTests } from '@/state/app';
import { routes } from '@/ui/routes';

import { ANA, BEN, CAM, makeAccount, makeLetter, tick } from '../../data/helpers';
import { show } from '../people/render';

// Only which letters are there matters here, so each card is its id.
jest.mock('@/features/letters/LetterCard', () => {
  const { Text } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    LetterCard: ({ hit }: { hit: { letter: Letter } }) => <Text testID="letter">{hit.letter.id}</Text>,
    AnswerCard: ({ letter }: { letter: Letter }) => <Text testID="letter" accessibilityLabel="sealed answer">{letter.id}</Text>,
  };
});
interface MockListProps {
  data: Letter[]; renderItem: (row: { item: Letter; index: number }) => ReactNode; onEndReached: () => void; keyExtractor: (row: Letter) => string;
  ListHeaderComponent?: ReactNode; ListEmptyComponent?: ReactNode; ListFooterComponent?: ReactNode;
}
// A real list shows only the rows that fit. This one shows all it was given, and a button stands for scrolling to the end.
jest.mock('react-native/Libraries/Lists/FlatList', () => {
  const { Pressable, View: Box } = jest.requireActual<typeof import('react-native')>('react-native');
  const List = (p: MockListProps) => (
    <Box>
      {p.ListHeaderComponent}
      {p.data.length === 0 ? p.ListEmptyComponent : p.data.map((item, index) => <Box key={p.keyExtractor(item)}>{p.renderItem({ item, index })}</Box>)}
      {p.ListFooterComponent}
      <Pressable testID="scroll on" onPress={p.onEndReached} />
    </Box>
  );
  return { __esModule: true, default: List };
});

const DAN = '00000000-0000-4000-8000-00000000000d';
const QUIET = CAM;
const PEOPLE = [[BEN, 'Ben'], [CAM, 'Cam'], [DAN, 'Dan']] as const;
const OPENED = '2026-12-05T00:00:00Z';
const yesNo = [false, true];
const settle = () => act(async () => tick(25));

/** Each kind, direction and state once for each person, and enough of the usual ones to fill more than a page. */
function mailbox(): Letter[] {
  const letters: Letter[] = [];
  const add = (patch: Partial<Letter>) => {
    const n = letters.length;
    // Mixed, so that no page holds only one kind or one person. Some at the same moment.
    const day = String(1 + ((n * 7) % 28)).padStart(2, '0');
    // Answers come in another order than the questions were asked, each at a moment of its own.
    const answer = patch.answer && { ...patch.answer, answered_at: new Date(Date.UTC(2026, 11, 6) + ((n * 37) % 1000) * 60_000).toISOString() };
    letters.push(makeLetter({ ...patch, ...(answer ? { answer } : {}), sent_at: `2026-11-${day}T10:00:00Z`, favorite: n % 5 === 0, later: n % 6 === 4 }));
  };
  for (const [other_id] of PEOPLE) {
    for (const mine of yesNo) for (const opened of yesNo) for (const archived of yesNo) {
      const state = { other_id, mine, opened_at: opened ? OPENED : null, archived };
      add({ ...state, kind: 'note' });
      add({ ...state, kind: 'question' });
      add({ ...state, kind: 'question', answer: { body: 'Yes', stationery: 'cloud', answered_at: OPENED } });
    }
    // More new answers, more than half of them to questions that were put away.
    for (let i = 0; i < 5; i++) add({ other_id, mine: true, kind: 'question', archived: i % 2 === 0, answer: { body: 'Yes', stationery: 'cloud', answered_at: OPENED } });
    for (let i = 0; i < 35; i++) add({ other_id, kind: i % 4 === 3 ? 'question' : 'note', opened_at: i % 3 === 0 ? OPENED : null });
  }
  return letters;
}

const isNew = (l: Letter) => l.mine && l.answer !== null && l.opened_at === null;
/** What belongs where, said without the app's own filters. */
const belongs = {
  notes: (l: Letter) => l.kind === 'note' && !l.mine && !l.archived,
  'For you': (l: Letter) => l.kind === 'question' && !l.mine && !l.archived && !l.answer,
  Asked: (l: Letter) => l.kind === 'question' && l.mine && !l.archived && !l.answer,
  Answered: (l: Letter) => l.kind === 'question' && l.answer !== null && (!l.archived || isNew(l)),
  'Kept for later': (l: Letter) => l.kind === 'question' && !l.mine && !l.answer && l.later,
};

const page = (name: string) => within(screen.getByTestId(name));
const ids = (name: string) => page(name).queryAllByTestId('letter').map((node) => String(node.props.children));
/** Those that are the envelope of an answer. */
const envelopes = (name: string) => page(name).queryAllByLabelText('sealed answer').map((node) => String(node.props.children));
const tap = async (name: string, role: 'radio' | 'button', label: string | RegExp) => {
  // A dot adds words to the name of a tab.
  const wanted = role === 'radio' && typeof label === 'string' && name === 'questions' ? new RegExp(`^${label}`) : label;
  await fireEvent.press(page(name).getByRole(role, { name: wanted }));
  await settle();
};
/** Scrolls until nothing more comes. */
async function all(name: string): Promise<string[]> {
  for (let before = -1; ids(name).length !== before;) {
    before = ids(name).length;
    await fireEvent.press(page(name).getByTestId('scroll on'));
    await settle();
  }
  return ids(name);
}
const sorted = (list: string[]) => [...list].sort();
const which = (letters: Letter[], rule: (l: Letter) => boolean) => sorted(letters.filter(rule).map((l) => l.id));

async function open(more?: ReactNode) {
  const [ben] = makeAccount(ANA).connections;
  const connections: Connection[] = PEOPLE.map(([user_id, display_name]) => ({ ...ben!, id: `conn-${display_name}`, user_id, display_name, muted: user_id === QUIET }));
  // Like the tabs: all of them stay where they are while another one is used.
  const t = await show(
    <>
      <View testID="notes"><Notes /></View><View testID="questions"><Questions /></View><View testID="archive"><Archive /></View>
      <View testID="sent"><Sent /></View>
      {more}
    </>,
    { account: { connections } },
  );
  const deliver = (letters: Letter[]) => act(async () => {
    for (const letter of letters) t.server.put(ANA, letter);
    await t.runtime.scope().sync({ fresh: true });
    await tick(25);
  });
  const now = () => [...t.server.mailboxes.get(ANA)!.letters.values()];
  return { t, deliver, now };
}

/** Compares every list with what belongs there, and returns where each letter was seen. */
async function lookEverywhere(letters: Letter[]) {
  const seen = new Set<string>();
  const expectList = (list: string[], rule: (l: Letter) => boolean) => {
    expect(new Set(list).size).toBe(list.length);
    expect(sorted(list)).toEqual(which(letters, rule));
    list.forEach((id) => seen.add(id));
  };
  // Notes: the quiet people closed, then open below their heading.
  const loud = await all('notes');
  expectList(loud, (l) => belongs.notes(l) && l.other_id !== QUIET);
  await tap('notes', 'button', /^Quiet people/);
  while (page('notes').queryByRole('button', { name: 'Show more' })) await tap('notes', 'button', 'Show more');
  const both = ids('notes');
  expect(both.slice(-loud.length)).toEqual(loud);
  expectList(both.slice(0, -loud.length), (l) => belongs.notes(l) && l.other_id === QUIET);
  await tap('notes', 'button', 'Close quiet people');
  for (const [user, name] of PEOPLE) {
    await tap('notes', 'radio', name);
    expectList(await all('notes'), (l) => belongs.notes(l) && l.other_id === user);
  }
  await tap('notes', 'radio', 'Everyone');

  const newest = letters.filter((l) => isNew(l) && l.other_id !== QUIET).sort((a, b) => Date.parse(b.answer!.answered_at) - Date.parse(a.answer!.answered_at));
  for (const tab of ['For you', 'Asked', 'Answered'] as const) {
    await tap('questions', 'radio', tab);
    const list = await all('questions');
    expectList(list, belongs[tab]);
    // Unopened answers are envelopes and come first, those of quiet people in their place among the others.
    expect(sorted(envelopes('questions'))).toEqual(tab === 'Answered' ? which(letters, isNew) : []);
    if (tab === 'Answered') expect(list.slice(0, newest.length)).toEqual(newest.map((l) => l.id));
  }
  await tap('questions', 'radio', 'For you');
  await fireEvent.press(page('questions').getByRole('checkbox', { name: 'Kept for later' }));
  await settle();
  expectList(await all('questions'), belongs['Kept for later']);
  await fireEvent.press(page('questions').getByRole('checkbox', { name: 'Kept for later' }));
  await settle();

  await tap('archive', 'radio', 'All kinds');
  await tap('archive', 'radio', 'Put away');
  expectList(await all('archive'), (l) => l.archived);
  expectList(await all('sent'), (l) => l.mine);
  // So far without "All correspondence", and still nothing is missing.
  expect([...seen].sort()).toEqual(which(letters, () => true));

  await tap('archive', 'radio', 'All correspondence');
  expectList(await all('archive'), () => true);
  for (const [name, rule] of [
    ['Notes', (l) => l.kind === 'note'], ['Questions', (l) => l.kind === 'question'], ['Favorites', (l) => l.favorite],
  ] as [string, (l: Letter) => boolean][]) {
    await tap('archive', 'radio', name);
    expectList(await all('archive'), rule);
    await tap('archive', 'radio', 'Put away');
    expectList(await all('archive'), (l) => l.archived && rule(l));
    await tap('archive', 'radio', 'All correspondence');
  }
}

afterEach(() => {
  delete params.kind;
  delete params.person;
  delete params.id;
  setAppForTests(null);
});

it('every letter of a mixed mailbox is where it belongs, before and after it is put away and brought back', async () => {
  const letters = mailbox();
  expect(letters.filter((l) => belongs.notes(l) && l.other_id !== QUIET).length).toBeGreaterThan(30);
  expect(letters.filter((l) => belongs.notes(l) && l.other_id === QUIET).length).toBeGreaterThan(20);
  const { t, deliver, now } = await open();
  await deliver(letters);
  await lookEverywhere(now());

  // One of every sort goes to the archive, and one of every sort comes out.
  const sort = (l: Letter) => [l.kind, l.mine, l.archived, l.answer !== null, l.opened_at !== null, l.other_id === QUIET].join();
  const moved = [...new Map(letters.map((l) => [sort(l), l])).values()];
  expect(moved.length).toBe(48);
  const { runtime } = t;
  const move = (back: boolean) => act(async () => {
    for (const l of moved) await runtime.scope().patch((o) => o.setLetterState(l.id, { archived: l.archived === back }));
    await runtime.scope().sync({ fresh: true });
    await tick(25);
  });
  await move(false);
  expect(now().filter((l) => letters.find((old) => old.id === l.id)!.archived !== l.archived)).toHaveLength(48);
  await lookEverywhere(now());
  await move(true);
  await lookEverywhere(now());
  expect(which(now(), (l) => l.archived)).toEqual(which(letters, (l) => l.archived));
}, 120_000);

it('new answers come first under Answered, also for questions put away, but not from quiet people, and are nowhere else', async () => {
  const { deliver } = await open();
  const asked = (other_id: string, patch: Partial<Letter> = {}) =>
    makeLetter({ mine: true, kind: 'question', other_id, answer: { body: 'Yes', stationery: 'cloud', answered_at: OPENED }, ...patch });
  // More from a quiet person than fit on a page, all of them newer.
  const quiet = Array.from({ length: 40 }, () => asked(QUIET, { sent_at: '2026-12-20T00:00:00Z' }));
  const [plain, away, looked] = [asked(BEN), asked(DAN, { archived: true }), asked(BEN, { opened_at: OPENED })];
  await deliver([...quiet, plain, away, looked]);
  expect(ids('questions')).toEqual([]);
  await tap('questions', 'radio', 'Asked');
  expect(ids('questions')).toEqual([]);
  await tap('questions', 'radio', 'Answered');
  const list = await all('questions');
  expect(sorted(list.slice(0, 2))).toEqual(sorted([plain.id, away.id]));
  expect(sorted(list.slice(2, 42))).toEqual(sorted(quiet.map((l) => l.id)));
  expect(list.slice(42)).toEqual([looked.id]);
  expect(ids('notes')).toEqual([]);
});

it('every new answer is under Answered, however many there are, until it was looked at', async () => {
  const { t, deliver } = await open();
  const letters = Array.from({ length: 5 }, (_, i) => makeLetter({
    mine: true, kind: 'question', other_id: BEN, archived: true, sent_at: `2026-11-0${i + 1}T10:00:00Z`,
    answer: { body: 'Yes', stationery: 'cloud', answered_at: `2026-12-0${5 - i}T10:00:00Z` }, // the oldest question has the newest answer
  }));
  const quiet = makeLetter({ mine: true, kind: 'question', other_id: QUIET, archived: true, answer: { body: 'Yes', stationery: 'cloud', answered_at: '2026-12-20T10:00:00Z' } });
  await deliver([...letters, quiet]);
  expect(page('questions').getByRole('radio', { name: 'For you' })).toBeChecked(); // nothing changes the tab by itself
  await tap('questions', 'radio', 'Answered');
  expect(ids('questions')).toEqual([...letters, quiet].map((l) => l.id));
  expect(envelopes('questions')).toEqual(ids('questions'));

  const look = (seen: Letter[]) => act(async () => {
    for (const l of seen) await t.runtime.scope().patch((o) => o.setLetterState(l.id, { opened: true }));
    await tick(25);
  });
  await look([letters[0]!, letters[4]!]);
  expect(ids('questions')).toEqual([letters[1]!.id, letters[2]!.id, letters[3]!.id, quiet.id]);
  await tap('questions', 'radio', 'Asked');
  await look(letters);
  await tap('questions', 'radio', 'Answered');
  // Only the quiet person's is left. And "Answers will gather here" is not said while there is one.
  expect(ids('questions')).toEqual([quiet.id]);
  expect(page('questions').queryByText('Answers will gather here')).toBeNull();
  await look([quiet]);
  expect(ids('questions')).toEqual([]);
  expect(page('questions').getByText('Answers will gather here')).toBeOnTheScreen();
  expect(ids('archive')).toHaveLength(6);
});

it('a question that was put away and is then kept for later is where the message says', async () => {
  const question = makeLetter({ kind: 'question', opened_at: OPENED, archived: true });
  params.id = question.id;
  const { t, deliver } = await open(<View testID="page of the letter"><LetterScreen /></View>);
  await deliver([question]);
  await tap('page of the letter', 'button', 'Keep for later');
  expect(screen.getByText('Kept for later. You’ll find it in Questions.')).toBeOnTheScreen();
  await fireEvent.press(page('questions').getByRole('checkbox', { name: 'Kept for later' }));
  await settle();
  expect(ids('questions')).toEqual([question.id]);
  expect(t.server.mailboxes.get(ANA)!.letters.get(question.id)).toMatchObject({ later: true, archived: true });
});

it('what "Put away" says about a question is true', () => {
  const answer = { body: 'Yes', stationery: 'cloud', answered_at: OPENED } as const;
  expect(putAwayHint(makeLetter({ kind: 'question', opened_at: OPENED }))).toMatch(/^It leaves Questions/);
  expect(putAwayHint(makeLetter({ kind: 'question', opened_at: OPENED, later: true }))).toMatch(/stays under “Kept for later”$/);
  expect(putAwayHint(makeLetter({ kind: 'question', mine: true, answer }))).toMatch(/until you open the answer$/);
  expect(putAwayHint(makeLetter({ kind: 'question', mine: true, answer, opened_at: OPENED, later: true }))).toMatch(/^It leaves Questions/);
});

it('the quiet people keep their order when names change, so the lists that leave them out stay as they are', async () => {
  const [ben] = makeAccount(ANA).connections;
  const connections = [[BEN, 'Zoe'], [CAM, 'Amy']].map(([user_id, display_name]) => ({ ...ben!, id: `conn-${display_name}`, user_id: user_id!, display_name: display_name!, muted: true }));
  let people: ReturnType<typeof usePeople> | undefined;
  const Probe = () => {
    const now = usePeople();
    useEffect(() => {
      people = now;
    });
    return null;
  };
  await show(<Probe />, { account: { connections } });
  expect(people!.all.map((c) => c.user_id)).toEqual([CAM, BEN]); // by name
  expect(people!.quiet).toEqual([BEN, CAM]);
});

it('leads from Notes to the notes one sent and began, also when nothing is there', async () => {
  const { t } = await open();
  await tap('notes', 'button', 'Sent');
  expect(router.push).toHaveBeenLastCalledWith(routes.sent('note'));
  await tap('notes', 'button', 'Drafts');
  expect(router.push).toHaveBeenLastCalledWith(routes.drafts('note'));

  const draft = (kind: 'note' | 'question' | 'answer', letterId: string | null = null) =>
    act(() => t.runtime.scope().moveDraft(kind, kind, { kind, connectionId: null, letterId, body: 'Begun', style: {} }));
  await draft('note');
  await draft('question');
  await draft('answer', 'some-question');
  await settle();
  await tap('notes', 'button', 'Drafts (1)');
  expect(router.push).toHaveBeenLastCalledWith(routes.drafts('note'));
  for (const tab of ['For you', 'Asked', 'Answered']) {
    await tap('questions', 'radio', tab);
    router.push.mockClear();
    await tap('questions', 'button', 'Drafts (2)'); // a question and an answer
    expect(router.push).toHaveBeenLastCalledWith(routes.drafts('question'));
  }
});

it('hands out a new answer without its words', async () => {
  const { t, deliver } = await open();
  await deliver([makeLetter({ mine: true, kind: 'question', opened_at: null, answer: { body: 'By the lake', stationery: 'cloud', answered_at: OPENED } })]);
  expect((await t.runtime.scope().find({ answered: true }, { sealedFirst: [], answersExcept: [] })).items).toMatchObject([{ top: true, letter: { answer: { body: '' } } }]);
});

it('Sent shows one kind, or both', async () => {
  const letters = mailbox();
  for (const kind of ['note', 'question', undefined] as const) {
    if (kind) params.kind = kind;
    else delete params.kind;
    const { deliver } = await open();
    await deliver(letters);
    expect(sorted(await all('sent'))).toEqual(which(letters, (l) => l.mine && (!kind || l.kind === kind)));
    await screen.unmount();
    setAppForTests(null);
  }
});

it('"everything between you" opens all correspondence with that person', async () => {
  params.person = DAN;
  const letters = mailbox();
  const { deliver } = await open();
  await deliver(letters);
  expect(page('archive').getByRole('radio', { name: 'All correspondence' })).toBeChecked();
  expect(sorted(await all('archive'))).toEqual(which(letters, (l) => l.other_id === DAN));
});
