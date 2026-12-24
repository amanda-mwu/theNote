/** What every shared control owes to everyone: room for a finger, a sign besides colour, and words for what went wrong. */
import '../people/natives';

import { fireEvent, render, screen, type RenderResult } from '@testing-library/react-native';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { ReactElement } from 'react';
import { AccessibilityInfo, Dimensions, StyleSheet, type TextStyle } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { Problem, SiteLinks, WaitingPage } from '@/features/settings/parts';
import {
  AvatarPicker, Banner, Button, CharacterCount, Chip, CodeInput, ConfirmDialog, EmptyState, EnvelopeListSkeleton, ErrorState, FavoriteButton, Header, IconButton,
  ListRow, OfflineBanner, PersonColorPicker, SealPicker, SectionHeader, SegmentedControl, Sheet, StampPicker, StampUnlock, StationeryPicker, SwitchRow, TextField, ToastProvider,
  useAnnounceChange,
} from '@/ui/components';
import { ThemeProvider } from '@/ui/theme';

import { show as showInApp } from '../people/render';

const metrics = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, right: 0, bottom: 0, left: 0 } };
const show = (element: ReactElement) => render(
  <SafeAreaProvider initialMetrics={metrics}>
    <ThemeProvider mode="light" reducedMotion><ToastProvider>{element}</ToastProvider></ThemeProvider>
  </SafeAreaProvider>,
);
const nothing = () => undefined;
const action = { label: 'Do it', onPress: nothing };

interface Node { type: string; props: Record<string, unknown>; children: (Node | string)[] | null }
const nodes = (tree: unknown): Node[] =>
  Array.isArray(tree) ? tree.flatMap(nodes) : tree && typeof tree === 'object' ? [tree as Node, ...nodes((tree as Node).children)] : [];

const textSize = (fontScale: number) => {
  const window = { width: 390, height: 844, scale: 3, fontScale };
  Dimensions.set({ window, screen: window });
};
beforeEach(() => textSize(1));

it.each([1, 2])('leaves at least 48 for a finger on every control, with text %s times as large', async (fontScale) => {
  textSize(fontScale);
  await show(
    <>
      <Header title="Page" onBack={nothing} actions={<IconButton icon="more" label="More" onPress={nothing} />} />
      <Button label="Primary" onPress={nothing} />
      <Button label="Small" size="inline" variant="quiet" onPress={nothing} />
      <Chip label="Chip" onPress={nothing} />
      <Chip label="Filter" removable onPress={nothing} />
      <SegmentedControl label="Which" value="a" onChange={nothing} options={[{ value: 'a', label: 'One' }, { value: 'b', label: 'Two' }]} />
      <ListRow title="Row" onPress={nothing} />
      <SwitchRow title="Switch" value onValueChange={nothing} />
      <SectionHeader title="Section" action={action} />
      <Banner message="News" action={action} onDismiss={nothing} />
      <EmptyState illustration="mailbox" title="Empty" action={action} secondaryAction={action} />
      <FavoriteButton value onChange={nothing} />
      <SiteLinks pages={[{ page: 'terms', title: 'Terms' }]} />
      <AvatarPicker value="owl" onChange={nothing} />
      <StationeryPicker value="meadow" onChange={nothing} />
      <StampPicker value="moon" unlocked={['moon']} onChange={nothing} />
      <SealPicker value="leaf" onChange={nothing} />
      <PersonColorPicker value="sage" onChange={nothing} />
      <TextField label="Field" value="" />
      <CodeInput value="" onChange={nothing} />
      <Sheet visible title="Sheet" onClose={nothing}><ListRow title="In a sheet" onPress={nothing} /></Sheet>
      <ConfirmDialog visible title="Sure?" message="Really." confirmLabel="Yes" onConfirm={nothing} onCancel={nothing} />
    </>,
  );
  const n = (value: unknown) => (typeof value === 'number' ? value : 0);
  const tree = nodes(screen.toJSON());
  const styleOf = (node: Node) => (StyleSheet.flatten(node.props.style as TextStyle) ?? {}) as TextStyle;
  /** The field for a code lies over its cells and is as tall as they are. */
  const cells = (field: Node) => Math.max(...tree.filter((t) => t.children?.includes(field)).flatMap((t) => nodes(t.children)).map((t) => n(styleOf(t).height)));
  const controls = tree.filter((node) => {
    const { onClick, accessible, accessibilityRole } = node.props;
    return node.type === 'TextInput' || (node.type === 'Text' && accessibilityRole === 'button') || (typeof onClick === 'function' && accessible !== false);
  });
  const small = controls.map((node) => {
    const s = styleOf(node);
    const lines = n(s.lineHeight) + (n(s.paddingTop) || n(s.paddingVertical)) + (n(s.paddingBottom) || n(s.paddingVertical));
    const over = s.position === 'absolute' && s.top === 0 && s.bottom === 0 ? cells(node) : 0;
    return { name: String(node.props.accessibilityLabel ?? node.type), height: Math.max(n(s.height), n(s.minHeight), lines, over), width: n(s.width) || 48 };
  });
  expect(controls.length).toBeGreaterThan(50);
  expect(small.filter((c) => c.height < 48 || c.width < 48)).toEqual([]);
});

describe('with keys only', () => {
  const styleOf = (name: string) => StyleSheet.flatten(screen.getByLabelText(name).props.style as TextStyle);
  it('Enter works on the button of a banner', async () => {
    const onPress = jest.fn();
    await show(<Banner message="News" action={{ label: 'Do it', onPress }} />);
    const button = screen.getByRole('button', { name: 'Do it' });
    // Android sends Enter as a click, and only to a view with `focusable`; a pressable text has no such thing.
    expect(button.type).toBe('View');
    expect(button.props.focusable).toBe(true);
    await fireEvent(button, 'click', {});
    expect(onPress).toHaveBeenCalledTimes(1);
  });
  it.each([
    ['Sheet', <Sheet key="s" visible title="Sheet" onClose={nothing}><Button label="Inside" onPress={nothing} /></Sheet>],
    ['ConfirmDialog', <ConfirmDialog key="c" visible title="Sure?" message="Really." confirmLabel="Inside" onConfirm={nothing} onCancel={nothing} />],
  ])('%s has no stop that nobody can see', async (_name, element) => {
    await show(element);
    const stops = nodes(screen.toJSON()).filter((n) => n.props.focusable === true);
    expect(stops.length).toBeGreaterThan(1);
    expect(stops.filter((n) => !n.props.accessibilityLabel)).toEqual([]);
  });
  it('the ring lies inside a row, where its card cannot cut it off, and around everything else', async () => {
    await show(<><ListRow title="Row" onPress={nothing} /><SwitchRow title="Switch" value onValueChange={nothing} /><Button label="Button" onPress={nothing} /></>);
    for (const [name, inside] of [['Row', true], ['Switch', true], ['Button', false]] as const) {
      await fireEvent(screen.getByLabelText(name), 'focus', { target: null });
      expect(styleOf(name)).toMatchObject({ outlineWidth: 3, outlineStyle: 'solid' });
      expect(Number(styleOf(name)!.outlineOffset) <= -3).toBe(inside);
      await fireEvent(screen.getByLabelText(name), 'blur', { target: null });
      expect(styleOf(name)!.outlineWidth).toBeUndefined();
    }
  });
});

describe('what is chosen', () => {
  /** The drawing without any colour, and without what only a screen reader gets. */
  const grey = (view: RenderResult) => JSON.stringify(view.toJSON(), (key, value: unknown) =>
    /color|fill|stroke$|tint|shadow|^accessib|^aria|^on[A-Z]/i.test(key) ? undefined : value);
  it.each<[string, 'radio' | 'checkbox' | 'switch', (on: boolean) => ReactElement]>([
    ['Chip', 'checkbox', (on) => <Chip label="Kept for later" selected={on} onPress={nothing} />],
    ['SegmentedControl', 'radio', (on) => <SegmentedControl label="Which" value={on ? 'a' : 'b'} onChange={nothing} options={[{ value: 'a', label: 'One' }]} />],
    ['SwitchRow', 'switch', (on) => <SwitchRow title="Quiet" value={on} onValueChange={nothing} />],
    ['FavoriteButton', 'switch', (on) => <FavoriteButton value={on} onChange={nothing} />],
    ['a picker without names', 'radio', (on) => <AvatarPicker value={on ? 'owl' : null} onChange={nothing} />],
  ])('%s can be told without seeing colours, and is spoken', async (_name, role, element) => {
    const off = await show(element(false));
    const before = grey(off);
    expect(screen.queryAllByRole(role, { checked: true })).toHaveLength(0);
    await off.unmount();
    const on = await show(element(true));
    expect(grey(on)).not.toBe(before);
    expect(screen.getAllByRole(role, { checked: true })).toHaveLength(1);
  });
});

describe('what went wrong is read out', () => {
  const WRONG = 'That didn’t work.';
  const announce = jest.mocked(AccessibilityInfo.announceForAccessibility);
  beforeEach(() => announce.mockClear());

  it.each([
    ['a field', <TextField key="f" label="Name" value="" error={WRONG} />, 'Name'],
    ['a code', <CodeInput key="c" label="Code" value="" onChange={nothing} error={WRONG} />, 'Code, 8 digits'],
    ['a page', <Problem key="p" message={WRONG} />, null],
    ['an empty list', <ErrorState key="e" title="Oh." message={WRONG} />, null],
  ])('for %s', async (_name, element, field) => {
    await show(element);
    // Android speaks a live region; iOS has none and is told. Jest runs as iOS.
    let live = false;
    for (let node = screen.getByText(WRONG).parent; node; node = node.parent) live ||= ['polite', 'assertive'].includes(String(node.props.accessibilityLiveRegion));
    expect(live).toBe(true);
    expect(announce).toHaveBeenCalledTimes(1);
    expect(announce.mock.calls[0]![0]).toContain(WRONG);
    if (field) expect(screen.getByLabelText(field).props.accessibilityHint).toBe(WRONG);
  });
});

describe('iPhones are told what Android reads out by itself', () => {
  const now = jest.mocked(AccessibilityInfo.announceForAccessibility);
  const later = jest.mocked(AccessibilityInfo.announceForAccessibilityWithOptions);
  const heard = () => now.mock.calls.map(([words]) => words);
  beforeEach(() => { now.mockClear(); later.mockClear(); });
  const page = (element: ReactElement) => (
    <SafeAreaProvider initialMetrics={metrics}>
      <ThemeProvider mode="light" reducedMotion><ToastProvider>{element}</ToastProvider></ThemeProvider>
    </SafeAreaProvider>
  );

  it('the characters left: once when few are left and once over the limit, not at every letter', async () => {
    const count = (length: number) => page(<CharacterCount value={'a'.repeat(length)} limit={1000} />);
    await render(count(900));
    expect(heard()).toEqual([]);
    for (let length = 975; length <= 1005; length++) await screen.rerender(count(length));
    expect(heard()).toEqual(['At most 20 characters left.', 'Over the limit.']);
    for (let length = 1004; length >= 995; length--) await screen.rerender(count(length));
    expect(heard().slice(2)).toEqual(['At most 20 characters left.']);
  });

  it('something that is always there: only when it changes', async () => {
    const Month = ({ words }: { words: string | undefined }) => { useAnnounceChange(words); return null; };
    await render(<Month words="From May" />);
    expect(heard()).toEqual([]);
    for (const words of ['From June', 'From June', undefined, 'From June']) await screen.rerender(<Month words={words} />);
    expect(heard()).toEqual(['From June', 'From June']);
  });

  it('a new stamp: after the words it comes with', async () => {
    await show(<StampUnlock stamp="moon" label="New stamp: Moon" />);
    expect(later.mock.calls).toEqual([['New stamp: Moon', { queue: true }]]);
    expect(heard()).toEqual([]);
  });

  it('a banner that answers something, but not one that stands on the page', async () => {
    await show(<><Banner tone="success" message="Sent." /><Banner news message="Waiting" /><Banner message="Good to know" /><Banner tone="warning" message="Mind" /><OfflineBanner /></>);
    expect(heard()).toEqual(['Sent.', 'Waiting']);
  });

  it('in every file: as many announcements as live regions', () => {
    const src = join(__dirname, '../../../src');
    /** Live regions that need no announcement, and why. */
    const silent: Record<string, number> = {
      // Alone on its page, so VoiceOver goes there; what became of the letter is said after it.
      'ui/components/EnvelopeSealing.tsx': 1,
    };
    const differ: string[] = [];
    let regions = 0;
    for (const name of readdirSync(src, { recursive: true, encoding: 'utf8' })) {
      const file = name.replaceAll('\\', '/');
      if (!/\.tsx?$/.test(file) || file === 'ui/components/announce.ts') continue;
      const text = readFileSync(join(src, name), 'utf8').replace(/\/\*[^]*?\*\/|(?<!:)\/\/.*/g, '');
      const live = (text.match(/accessibilityLiveRegion|aria-live/g) ?? []).length;
      const said = (text.match(/\b(?:useAnnounce|useAnnounceChange|announce)\(/g) ?? []).length;
      regions += live;
      if (live - (silent[file] ?? 0) > said) differ.push(`${file}: ${live} live, ${said} said`);
      // One way to say things, so that the count above holds.
      if (/announceForAccessibility/.test(text) && file !== 'state/CaptchaCheck.tsx') differ.push(`${file}: use announce()`);
    }
    expect(regions).toBeGreaterThan(10);
    expect(differ).toEqual([]);
  });
});

it.each([['a list', <EnvelopeListSkeleton key="l" />], ['a page', <WaitingPage key="w" title="Account" />]])('the placeholder of %s says "Loading" once', async (_name, element) => {
  await showInApp(element); // the page's way back asks for the account
  expect(screen.getAllByRole('progressbar', { name: 'Loading' })).toHaveLength(1);
});
