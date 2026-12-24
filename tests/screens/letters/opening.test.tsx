/** The envelope while it opens. Animations wait here until a test ends them. */
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { EnvelopeOpening } from '@/ui/components/EnvelopeOpening';
import { Text } from '@/ui/components/Text';
import { ThemeProvider } from '@/ui/theme';

import { tapTwice } from '../start/render';

interface Run { duration: number; done: ((finished: boolean) => void) | undefined }
const mockRuns: Run[] = [];
jest.mock('react-native-reanimated', () => {
  const { useRef } = jest.requireActual<typeof import('react')>('react');
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    __esModule: true,
    default: { View },
    Easing: { linear: (t: number) => t },
    useSharedValue: (value: unknown) => useRef({ value }).current,
    useAnimatedStyle: (get: () => object) => get(),
    useAnimatedReaction: () => undefined,
    cancelAnimation: () => {
      mockRuns.at(-1)?.done?.(false);
    },
    withTiming: (value: unknown, { duration }: { duration: number }, done?: Run['done']) => {
      mockRuns.push({ duration, done });
      return value;
    },
  };
});
jest.mock('react-native-worklets', () => ({ scheduleOnRN: (task: () => void) => task() }));

const WORDS = 'Only for you';
const LABEL = 'Note from Ben. Sealed.';
const onOpen = jest.fn();
const onOpened = jest.fn();
const metrics = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, right: 0, bottom: 0, left: 0 } };

const show = (reducedMotion: boolean, stamped = true) =>
  render(
    <SafeAreaProvider initialMetrics={metrics}>
      <ThemeProvider mode="light" reducedMotion={reducedMotion}>
        <EnvelopeOpening
          stationery="meadow" envelope="classic" seal="flower" stamp={stamped ? 'heart' : undefined} name="Ana" label={LABEL}
          onOpen={onOpen} onOpened={onOpened} after={<Text>Below</Text>}
        >
          <Text>{WORDS}</Text>
        </EnvelopeOpening>
      </ThemeProvider>
    </SafeAreaProvider>,
  );
const tap = () => fireEvent.press(screen.getByRole('button', { name: LABEL }));
const end = (run: Run) => act(async () => run.done?.(true));
const readable = () => screen.queryByText(WORDS, { includeHiddenElements: false });
const mounted = () => screen.queryByText(WORDS, { includeHiddenElements: true });

beforeEach(() => {
  mockRuns.length = 0;
  jest.clearAllMocks();
});

it('holds no words while it is closed, and offers them to a screen reader once, when it is open', async () => {
  await show(false);
  expect(mounted()).toBeNull();
  expect(onOpen).not.toHaveBeenCalled();
  await tap();
  expect(onOpen).toHaveBeenCalledTimes(1);
  expect(mounted()).not.toBeNull();
  expect(readable()).toBeNull();
  await end(mockRuns[0]!);
  expect(onOpened).toHaveBeenCalledTimes(1);
  expect(readable()).toBeOnTheScreen();
  expect(screen.getByText('Below')).toBeOnTheScreen();
  expect(screen.queryByRole('button', { name: LABEL })).toBeNull();
});

it('keeps the words from TalkBack and VoiceOver until they can be read', async () => {
  const hidden = () => {
    const found: Record<string, unknown>[] = [];
    for (let node = mounted()?.parent; node; node = node.parent) found.push(node.props);
    return { talkBack: found.some((p) => p.importantForAccessibility === 'no-hide-descendants'), voiceOver: found.some((p) => p.accessibilityElementsHidden === true) };
  };
  await show(false);
  await tap();
  expect(hidden()).toEqual({ talkBack: true, voiceOver: true });
  await end(mockRuns[0]!);
  expect(hidden()).toEqual({ talkBack: false, voiceOver: false });
});

it('takes two presses before the screen could change as one', async () => {
  await show(false);
  await tapTwice(LABEL);
  expect(onOpen).toHaveBeenCalledTimes(1);
  expect(mockRuns).toHaveLength(1);
});

it('ignores a press in the moment in which it ends', async () => {
  await show(false);
  await tap();
  const late = screen.getByRole('button', { name: LABEL }).props.onClick as (event: object) => void;
  await act(async () => {
    mockRuns[0]!.done?.(true);
    late({ nativeEvent: {}, persist: () => undefined, stopPropagation: () => undefined, preventDefault: () => undefined });
  });
  expect(mockRuns).toHaveLength(1);
  expect(onOpened).toHaveBeenCalledTimes(1);
});

it('shows the letter at once after a second tap, and opens it only once', async () => {
  await show(false);
  await tap();
  await tap();
  expect(mockRuns).toHaveLength(2);
  expect(mockRuns[1]!.duration).toBeLessThanOrEqual(200);
  await end(mockRuns[1]!);
  await end(mockRuns[0]!); // the long one ended in the same moment
  expect(readable()).toBeOnTheScreen();
  expect(onOpen).toHaveBeenCalledTimes(1);
  expect(onOpened).toHaveBeenCalledTimes(1);
});

it('only fades with reduced motion', async () => {
  await show(true);
  await tap();
  expect(mockRuns.map((r) => r.duration)).toEqual([200]);
  await end(mockRuns[0]!);
  expect(readable()).toBeOnTheScreen();
});

it('has nothing to turn over without a stamp, so it takes less time', async () => {
  await show(false);
  await tap();
  await screen.unmount();
  await show(false, false);
  await tap();
  expect(mockRuns[1]!.duration).toBeLessThan(mockRuns[0]!.duration);
});
