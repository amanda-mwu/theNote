/** The envelope while it is sealed. Tests move its time by hand and end its animations. */
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { StyleSheet, type ViewStyle } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { EnvelopeSealing } from '@/ui/components/EnvelopeSealing';
import { ThemeProvider } from '@/ui/theme';

interface Run { duration: number; done: ((finished: boolean) => void) | undefined }
const mockRuns: Run[] = [];
interface Value { value: number; set: (value: number) => void }
const mockValues = new Set<Value>();
jest.mock('react-native-reanimated', () => {
  const { useState } = jest.requireActual<typeof import('react')>('react');
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    __esModule: true,
    default: { View },
    Easing: { linear: (t: number) => t },
    useSharedValue: (value: number) => {
      const [shared] = useState(() => {
        const made: Value = { value, set: (next) => void (made.value = next) };
        mockValues.add(made);
        return made;
      });
      return shared;
    },
    useAnimatedStyle: (get: () => object) => get(),
    useAnimatedReaction: () => undefined,
    cancelAnimation: () => mockRuns.splice(0).forEach((run) => run.done?.(false)),
    withDelay: (_ms: number, value: unknown) => value,
    withTiming: (value: number, { duration }: { duration: number }, done?: Run['done']) => {
      mockRuns.push({ duration, done });
      return value;
    },
  };
});
jest.mock('react-native-worklets', () => ({ scheduleOnRN: (task: () => void) => task() }));
// Drawings with a name, to see which of them show.
jest.mock('@/art', () => {
  const { createElement } = jest.requireActual<typeof import('react')>('react');
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  const drawing = (testID: string) => () => createElement(View, { testID });
  return {
    ...jest.requireActual<object>('@/art'),
    StationeryEdge: ({ edge }: { edge: string }) => createElement(View, { testID: `sheet ${edge}` }),
    EnvelopeFlapOpen: drawing('open flap'), EnvelopeFlapClosed: drawing('closed flap'), SealArt: drawing('seal'),
    EnvelopeFace: drawing('address'), StampArt: drawing('stamp'),
  };
});

const onDone = jest.fn();
const onHaptic = jest.fn();
const metrics = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, right: 0, bottom: 0, left: 0 } };
const scene = (reducedMotion: boolean) => (
  <SafeAreaProvider initialMetrics={metrics}>
    <ThemeProvider mode="light" reducedMotion={reducedMotion}>
      <EnvelopeSealing stationery="meadow" envelope="classic" stamp="heart" seal="flower" name="Ben" onDone={onDone} onHaptic={onHaptic} />
    </ThemeProvider>
  </SafeAreaProvider>
);
const end = (run: Run | undefined) => act(async () => run?.done?.(true));
const tap = () => fireEvent.press(screen.getByLabelText('Sealing your letter'));

/** Styles of a drawing and of everything around it. */
function around(id: string) {
  const styles: ViewStyle[] = [];
  for (let node = screen.queryByTestId(id, { includeHiddenElements: true })?.parent; node; node = node.parent) {
    styles.push(StyleSheet.flatten(node.props.style as ViewStyle) ?? {});
  }
  return styles;
}
const scales = (id: string) => around(id).flatMap((s) => (Array.isArray(s.transform) ? s.transform : [])) as { scaleX?: number; scaleY?: number }[];
const visible = (id: string) =>
  around(id).length > 0 && around(id).every((s) => s.opacity === undefined || Number(s.opacity) > 0.05)
  && scales(id).every((t) => Math.abs(t.scaleX ?? 1) > 0.05 && Math.abs(t.scaleY ?? 1) > 0.05);
const away = (id: string) => around(id).some((s) => s.opacity === 0);
const folded = (id: string) => scales(id).some((t) => (t.scaleY ?? 1) < 0);

beforeEach(() => {
  mockRuns.length = 0;
  mockValues.clear();
  jest.clearAllMocks();
});

it('folds the sheet, puts it into the envelope, closes and seals it, and stamps the other side', async () => {
  await render(scene(false));
  const [time] = [...mockValues];
  const seen: string[] = [];
  for (let at = 0; at <= 100; at++) {
    time!.value = at / 100;
    await screen.rerender(scene(false));
    for (const [step, now] of [
      ['foot folded', folded('sheet foot')], ['head folded', folded('sheet head')], ['envelope', visible('open flap')],
      ['closed', visible('closed flap') && !visible('open flap')], ['sheet inside', away('sheet foot')],
      ['sealed', visible('seal')], ['turned over', visible('address') && !visible('seal')], ['stamped', visible('stamp')],
    ] as const) if (now && !seen.includes(step)) seen.push(step);
  }
  expect(seen).toEqual(['foot folded', 'head folded', 'envelope', 'closed', 'sheet inside', 'sealed', 'turned over', 'stamped']);
  expect(visible('address') && visible('stamp')).toBe(true);
});

it('ends soon after a tap, and says so only once', async () => {
  await render(scene(false));
  expect(mockRuns).toHaveLength(1);
  expect(onDone).not.toHaveBeenCalled();
  await tap();
  expect(mockRuns).toHaveLength(2);
  expect(mockRuns[1]!.duration).toBeLessThanOrEqual(550);
  await end(mockRuns[1]);
  await end(mockRuns[0]); // the long one ended in the same moment
  expect(onDone).toHaveBeenCalledTimes(1);
  expect(screen.queryByLabelText('Sealing your letter', { includeHiddenElements: false })).toBeNull();
});

it('claims nothing when the page is left midway', async () => {
  await render(scene(false));
  const [run] = mockRuns;
  await screen.unmount();
  expect(mockRuns).toHaveLength(0); // stopped
  expect(run!.duration).toBeGreaterThan(0);
  expect(onDone).not.toHaveBeenCalled();
  expect(onHaptic).not.toHaveBeenCalled();
});

it('with reduced motion only fades in the finished envelope', async () => {
  await render(scene(true));
  await screen.rerender(scene(true));
  expect(visible('address') && visible('stamp')).toBe(true);
  expect(away('sheet foot')).toBe(true);
  expect(mockRuns.map((r) => r.duration)).toEqual([200]);
  await end(mockRuns[0]);
  await end(mockRuns[1]);
  expect(onDone).toHaveBeenCalledTimes(1);
});
