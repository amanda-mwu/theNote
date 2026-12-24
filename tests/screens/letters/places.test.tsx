/** Where a letter can be found: on Notes, on Questions, in the Archive or under Sent. Every one of them, in every state it can be in. */
import { params } from './natives';

import { act, fireEvent, screen, within } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { View } from 'react-native';

import Archive from '@/app/(tabs)/archive';
import Notes from '@/app/(tabs)/index';
import Questions from '@/app/(tabs)/questions';
import Sent from '@/app/sent';
import type { Connection, Letter } from '@/domain/types';
import { setAppForTests } from '@/state/app';

import { ANA, BEN, CAM, makeAccount, makeLetter, tick } from '../../data/helpers';
import { show } from '../people/render';

// Only which letters are there matters here, so each card is its id.
jest.mock('@/features/letters/LetterCard', () => {
  const { Text } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    LetterCard: ({ hit }: { hit: { letter: Letter } }) => <Text testID="letter">{hit.letter.id}</Text>,
    AnswerCard: ({ letter }: { letter: Letter }) => <Text testID="answer">{letter.id}</Text>,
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
    letters.push(makeLetter({ ...patch, sent_at: `2026-11-${day}T10:00:00Z`, favorite: n % 5 === 0, later: n % 7 === 0 }));
  };
  for (const [other_id] of PEOPLE) {
    for (const mine of yesNo) for (const opened of yesNo) for (const archived of yesNo) {
      const state = { other_id, mine, opened_at: opened ? OPENED : null, archived };
      add({ ...state, kind: 'note' });
      add({ ...state, kind: 'question' });
      add({ ...state, kind: 'question', answer: { body: 'Yes', stationery: 'cloud', answered_at: OPENED } });
    }
    for (let i = 0; i < 35; i++) add({ other_id, kind: i % 4 === 3 ? 'question' : 'note', opened_at: i % 3 === 0 ? OPENED : null });
  }
  return letters;
}

/** What belongs where, said without the app's own filters. */
const belongs = {
  notes: (l: Letter) => l.kind === 'note' && !l.mine && !l.archived,
  'For you': (l: Letter) => l.kind === 'question' && !l.mine && !l.archived && !l.answer,
  Asked: (l: Letter) => l.kind === 'question' && l.mine && !l.archived && !l.answer,
  Answered: (l: Letter) => l.kind === 'question' && !l.archived && l.answer !== null,
};

const page = (name: string) => within(screen.getByTestId(name));
const ids = (name: string, what = 'letter') => page(name).queryAllByTestId(what).map((node) => String(node.props.children));
const tap = async (name: string, role: 'radio' | 'button', label: string | RegExp) => {
  await fireEvent.press(page(name).getByRole(role, { name: label }));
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

async function open() {
  const [ben] = makeAccount(ANA).connections;
  const connections: Connection[] = PEOPLE.map(([user_id, display_name]) => ({ ...ben!, id: `conn-${display_name}`, user_id, display_name, muted: user_id === QUIET }));
  // Like the tabs: all of them stay where they are while another one is used.
  const t = await show(
    <>
      <View testID="notes"><Notes /></View><View testID="questions"><Questions /></View><View testID="archive"><Archive /></View>
      <View testID="sent"><Sent /></View>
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

  for (const tab of ['For you', 'Asked', 'Answered'] as const) {
    await tap('questions', 'radio', tab);
    expectList(await all('questions'), belongs[tab]);
  }
  await tap('questions', 'radio', 'For you');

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

it('new answers stand on top of Questions, also for questions put away, but not from quiet people', async () => {
  const { deliver } = await open();
  const asked = (other_id: string, patch: Partial<Letter> = {}) =>
    makeLetter({ mine: true, kind: 'question', other_id, answer: { body: 'Yes', stationery: 'cloud', answered_at: OPENED }, ...patch });
  // More from a quiet person than fit on a page, all of them newer.
  const quiet = Array.from({ length: 40 }, () => asked(QUIET, { sent_at: '2026-12-20T00:00:00Z' }));
  const [plain, away, looked] = [asked(BEN), asked(DAN, { archived: true }), asked(BEN, { opened_at: OPENED })];
  await deliver([...quiet, plain, away, looked]);
  expect(sorted(ids('questions', 'answer'))).toEqual(sorted([plain.id, away.id]));
  expect(ids('notes', 'answer')).toEqual([]);
  expect(ids('notes')).toEqual([]);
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
