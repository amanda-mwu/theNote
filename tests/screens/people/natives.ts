/**
 * Import first: animations and navigation have no native half in tests. Values jump to their end here.
 * (Reanimated's own mock loads its native start-up code and fails.)
 */
jest.mock('react-native-reanimated', () => {
  const { useRef } = jest.requireActual<typeof import('react')>('react');
  const native = jest.requireActual<typeof import('react-native')>('react-native');
  const last = (_: unknown, value: unknown) => value;
  const first = (value: unknown, _options?: unknown, done?: (finished: boolean) => void) => {
    done?.(true);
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
    withRepeat: first,
    withDelay: last,
    withSequence: (...values: unknown[]) => values.at(-1),
  };
});
jest.mock('react-native-worklets', () => ({
  scheduleOnRN: (task: (...args: unknown[]) => void, ...args: unknown[]) => task(...args),
}));
const mockRouter = { push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: () => true };
const mockParams: Record<string, string> = {};
jest.mock('expo-router', () => ({
  useRouter: () => mockRouter,
  useLocalSearchParams: () => mockParams,
  useFocusEffect: (effect: () => void) => jest.requireActual<typeof import('react')>('react').useEffect(effect, [effect]),
}));
export { mockParams as params, mockRouter as router };
