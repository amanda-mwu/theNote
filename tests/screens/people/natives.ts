/**
 * Import first: animations and navigation have no native half in tests. Values jump to their end here.
 * (Reanimated's own mock loads its native start-up code and fails.)
 */
/** While `on`, animations do not end by themselves: `end` ends them. */
const mockHeld = { on: false, runs: [] as (() => void)[] };
jest.mock('react-native-reanimated', () => {
  const { useRef } = jest.requireActual<typeof import('react')>('react');
  const native = jest.requireActual<typeof import('react-native')>('react-native');
  const last = (_: unknown, value: unknown) => value;
  const first = (value: unknown, _options?: unknown, done?: (finished: boolean) => void) => {
    if (mockHeld.on) mockHeld.runs.push(() => done?.(true));
    else done?.(true);
    return value;
  };
  return {
    __esModule: true,
    default: { View: native.View, Text: native.Text, ScrollView: native.ScrollView, createAnimatedComponent: (c: unknown) => c },
    Easing: new Proxy({}, { get: () => () => (t: number) => t }),
    useSharedValue: (value: unknown) => useRef({ value }).current,
    useDerivedValue: (get: () => unknown) => ({ value: get() }),
    useAnimatedStyle: (get: () => object) => get(),
    useAnimatedReaction: () => undefined,
    cancelAnimation: () => undefined,
    withTiming: first,
    withRepeat: (value: unknown) => value, // never ends
    withDelay: last,
    withSequence: (...values: unknown[]) => values.at(-1),
  };
});
jest.mock('react-native-worklets', () => ({
  scheduleOnRN: (task: (...args: unknown[]) => void, ...args: unknown[]) => task(...args),
}));
/** A page that does not let itself be closed, and what it does instead. */
const mockHold = { on: false, held: undefined as ((options: { repeat: () => void }) => void) | undefined };
/** Called only when a page is really gone: `router.back`, the button of the phone and the swipe all ask the page first. */
const mockLeft = jest.fn();
const mockBack = () => {
  if (mockHold.on) mockHold.held?.({ repeat: () => { mockHold.on = false; mockLeft(); } });
  else mockLeft();
};
const mockRouter = { push: jest.fn(), replace: jest.fn(), back: jest.fn(mockBack), canGoBack: () => true, setParams: jest.fn() };
const mockParams: Record<string, string> = {};
/** What to run when the screen gets the focus again. */
const mockFocus = new Set<() => void>();
jest.mock('expo-router', () => ({
  useRouter: () => mockRouter,
  useLocalSearchParams: () => mockParams,
  usePreventRemove: (on: boolean, held: typeof mockHold.held) => {
    const { useLayoutEffect } = jest.requireActual<typeof import('react')>('react');
    useLayoutEffect(() => {
      mockHold.held = held;
    });
    useLayoutEffect(() => {
      mockHold.on = on;
      return () => {
        mockHold.on = false;
      };
    }, [on]);
    return () => void (mockHold.on = false);
  },
  useFocusEffect: (effect: () => void | (() => void)) =>
    jest.requireActual<typeof import('react')>('react').useEffect(() => {
      let leave = effect();
      const again = () => {
        leave?.();
        leave = effect();
      };
      mockFocus.add(again);
      return () => {
        mockFocus.delete(again);
        leave?.();
      };
    }, [effect]),
}));
/** Animations wait from here on, until the function that comes back is called. */
export function holdAnimations() {
  mockHeld.on = true;
  return () => {
    mockHeld.on = false;
    mockHeld.runs.splice(0).forEach((end) => end());
  };
}
/** The person was on another page and comes back. */
export const comeBack = () => mockFocus.forEach((again) => again());
/** Android's button or the iPhone's swipe. */
export { mockBack as swipeBack, mockLeft as left };
export { mockParams as params, mockRouter as router };
