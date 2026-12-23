/** What every shared control owes to everyone: room for a finger, a sign besides colour, and words for what went wrong. */
import '../people/natives';

import { render, screen, type RenderResult } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import { AccessibilityInfo, Dimensions, StyleSheet, type TextStyle } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { Problem, SiteLinks, WaitingPage } from '@/features/settings/parts';
import {
  AvatarPicker, Banner, Button, Chip, CodeInput, ConfirmDialog, EmptyState, EnvelopeListSkeleton, ErrorState, FavoriteButton, Header, IconButton,
  ListRow, PersonColorPicker, SealPicker, SectionHeader, SegmentedControl, Sheet, StampPicker, StationeryPicker, SwitchRow, TextField, ToastProvider,
} from '@/ui/components';
import { ThemeProvider } from '@/ui/theme';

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

it.each([['a list', <EnvelopeListSkeleton key="l" />], ['a page', <WaitingPage key="w" title="Account" />]])('the placeholder of %s says "Loading" once', async (_name, element) => {
  await show(element);
  expect(screen.getAllByRole('progressbar', { name: 'Loading' })).toHaveLength(1);
});
