/** The Archive starts with what was put away, offers everything else, and hides none of its choices. */
import { params, router } from './natives';

import { act, fireEvent, screen, within } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { Dimensions, StyleSheet, type ScaledSize, type ViewStyle } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import Archive from '@/app/(tabs)/archive';
import Notes from '@/app/(tabs)/index';
import Questions from '@/app/(tabs)/questions';
import Sent from '@/app/sent';
import { setAppForTests } from '@/state/app';
import { ToastProvider } from '@/ui/components';
import { routes } from '@/ui/routes';
import { ThemeProvider } from '@/ui/theme';

import { ANA, makeLetter, STYLE, tick } from '../../data/helpers';
import { press, show } from '../people/render';

interface Node { props: Record<string, unknown>; children: (Node | string)[] | null }
const nodes = (tree: unknown): Node[] =>
  Array.isArray(tree) ? tree.flatMap(nodes) : tree && typeof tree === 'object' ? [tree as Node, ...nodes((tree as Node).children)] : [];
const textSize = (window: ScaledSize) => Dimensions.set({ window, screen: window });
const USUAL = { width: 390, height: 844, scale: 3, fontScale: 1 };
const App = ({ children }: { children: ReactNode }) => (
  <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, ...USUAL }, insets: { top: 0, right: 0, bottom: 0, left: 0 } }}>
    <ThemeProvider mode="light" reducedMotion><ToastProvider>{children}</ToastProvider></ThemeProvider>
  </SafeAreaProvider>
);
const OPENED = '2026-12-05T00:00:00Z';
const settle = () => act(async () => tick(40));
const cards = () => screen.queryAllByRole('button', { name: /^(A note|A question)/ }).map((c) => String(c.props.accessibilityLabel));
const choose = async (name: string | RegExp) => {
  await fireEvent.press(screen.getByRole('radio', { name }));
  await settle();
};

async function open(...letters: Parameters<typeof makeLetter>[0][]) {
  const t = await show(<Archive />);
  await act(async () => {
    for (const letter of letters) t.server.put(ANA, makeLetter(letter));
    await t.runtime.scope().sync();
    await tick(30);
  });
  return t;
}

afterEach(() => {
  for (const key of Object.keys(params)) delete params[key];
  textSize(USUAL);
  setAppForTests(null);
});

it('starts with what was put away, and an empty start leads to everything', async () => {
  await open({ body: 'Soup', opened_at: OPENED });
  expect(screen.getByRole('radio', { name: 'Put away' })).toBeChecked();
  expect(screen.getByText('Nothing put away yet')).toBeOnTheScreen();
  expect(cards()).toEqual([]);
  await press('Look in all correspondence');
  await settle();
  expect(screen.getByRole('radio', { name: 'All correspondence' })).toBeChecked();
  expect(cards()).toHaveLength(1);
});

it('keeps the word and the filters when it looks in all correspondence', async () => {
  await open({ body: 'Soup is ready', opened_at: OPENED }, { body: 'Tea is ready', opened_at: OPENED }, { body: 'Bread', opened_at: OPENED, archived: true });
  expect(cards()).toHaveLength(1);
  await fireEvent.changeText(screen.getByLabelText('Search'), 'soup');
  await settle();
  expect(screen.getByText('Nothing you put away matches')).toBeOnTheScreen();
  await press('Look in all correspondence');
  await settle();
  expect(screen.getByLabelText('Search').props.value).toBe('soup');
  expect(cards()).toEqual([expect.stringContaining('Soup')]);
});

it('says how many filters are on, names them, and takes each one off', async () => {
  await open({ body: 'Got', opened_at: OPENED, archived: true }, { body: 'Gave', mine: true, archived: true });
  expect(cards()).toHaveLength(2);
  await press('Filters');
  await choose('Sent');
  await choose('Ben');
  await press('Show letters');
  expect(screen.getByRole('button', { name: 'Filters (2)' })).toBeOnTheScreen();
  expect(cards()).toEqual([expect.stringContaining('Gave')]);
  await press(/Sent$/);
  await settle();
  expect(screen.getByRole('button', { name: 'Filters (1)' })).toBeOnTheScreen();
  expect(cards()).toHaveLength(2);
});

it('on a small phone with text twice as large every choice wraps, and none lies in a strip that scrolls sideways', async () => {
  textSize({ width: 320, height: 568, scale: 2, fontScale: 2 });
  await open({ kind: 'question', body: 'Got', opened_at: OPENED, archived: true });
  await press('Filters');
  await choose('Received');
  await choose('Without an answer');
  await press('Show letters');
  expect(screen.getByRole('button', { name: 'Filters (2)' })).toBeOnTheScreen();
  const [views, kinds] = [screen.getByLabelText('Which letters'), screen.getByLabelText('Show')];
  for (const name of ['Put away', 'All correspondence']) expect(within(views).getByRole('radio', { name })).toBeOnTheScreen();
  for (const name of ['All kinds', 'Notes', 'Questions', 'Favorites']) expect(within(kinds).getByRole('radio', { name })).toBeOnTheScreen();

  const tree = nodes(screen.toJSON());
  expect(tree.filter((n) => n.props.horizontal)).toEqual([]);
  // Whatever stands around a choice or a filter in a row lets the next one go to a new line, or gives each a line of its own.
  const isChoice = (n: Node) => /^(Put away|All correspondence|All kinds|Notes|Questions|Favorites|Filters|Received|Without)/.test(String(n.props.accessibilityLabel ?? ''))
    && (n.props.accessibilityRole === 'radio' || n.props.accessibilityRole === 'button');
  const rows = tree.filter((n) => (n.children ?? []).some((child) => typeof child !== 'string' && isChoice(child)));
  expect(rows.length).toBeGreaterThanOrEqual(3);
  for (const row of rows) {
    const { flexDirection, flexWrap } = StyleSheet.flatten(row.props.style as ViewStyle) ?? {};
    expect(flexDirection !== 'row' || flexWrap === 'wrap').toBe(true);
  }
});

it('a question and an answer that were not sent are one tap away from Questions, a note from Notes', async () => {
  const question = makeLetter({ kind: 'question', body: 'Where to?', opened_at: OPENED });
  const t = await show(<><Notes /><Questions /></>);
  const scope = t.runtime.scope();
  await act(async () => {
    t.server.put(ANA, question);
    await scope.sync();
    for (const kind of ['note', 'question'] as const) {
      t.server.failNext('send_letter', 'not_connected');
      await scope.sendLetter({ kind, connectionId: 'conn-ben', body: `My ${kind}`, style: STYLE });
    }
    t.server.failNext('send_answer', 'not_connected');
    await scope.sendAnswer({ letterId: question.id, body: 'By the lake', stationery: 'cloud' });
    await tick(30);
  });
  expect((await scope.outbox.list()).map((i) => i.status)).toEqual(['attention', 'attention', 'attention']);
  const target = () => (router.push.mock.calls.at(-1) as [{ pathname: string; params?: Record<string, string> } | string])[0];
  await press('Have a look');
  expect(target()).toEqual(routes.sent());
  await press('Not sent yet');
  expect(target()).toEqual(routes.sent('question'));

  const words = () => ['My note', 'My question', 'By the lake'].filter((text) => screen.queryByText(text));
  for (const [kind, want] of [[undefined, 3], ['question', 2], ['note', 1]] as const) {
    if (kind) params.kind = kind;
    await screen.rerender(<App><Sent key={kind} /></App>);
    await settle();
    expect([kind, words().length]).toEqual([kind, want]);
  }
});
