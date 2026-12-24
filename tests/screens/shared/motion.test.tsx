/** Small movements at their start, middle and end. Tests move the clock by hand. */
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { useEffect, useState } from 'react';
import { StyleSheet, type ViewStyle } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { Button, FavoriteButton, Skeleton } from '@/ui/components';
import { lightColors, ThemeProvider } from '@/ui/theme';

/** A stretch of time from one value to the next. */
interface Leg { to: number; ms: number }
interface Plan { legs: Leg[]; repeat?: boolean }
interface Moving { from: number; began: number; plan: Plan }
const mockClock = { now: 0 };
/** Every shared value on the screen, with what moves it now. */
const mockMoving = new Map<object, Moving>();

/** Where a value is, `ms` after it set off. Straight lines: the curves are not what is checked here. */
const mockWhere = ({ from, began, plan: { legs, repeat } }: Moving) => {
  let left = mockClock.now - began;
  const whole = legs.reduce((sum, leg) => sum + leg.ms, 0);
  if (repeat) {
    left %= whole * 2; // there and back
    if (left > whole) left = whole * 2 - left;
  }
  let at = from;
  for (const { to, ms } of legs) {
    if (left < ms) return at + (to - at) * (left / ms);
    left -= ms;
    at = to;
  }
  return at;
};
jest.mock('react-native-reanimated', () => {
  const { useState: useOnce } = jest.requireActual<typeof import('react')>('react');
  const native = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    __esModule: true,
    default: { View: native.View, Text: native.Text, ScrollView: native.ScrollView },
    Easing: new Proxy({}, { get: () => () => (t: number) => t }),
    useSharedValue: (first: number) => useOnce(() => {
      let still = first;
      const shared = {
        get value(): number {
          const moving = mockMoving.get(shared);
          return moving ? mockWhere(moving) : still;
        },
        set value(next: number | Plan) {
          const from = shared.value as number;
          mockMoving.delete(shared);
          if (typeof next === 'number') still = next;
          else mockMoving.set(shared, { from, began: mockClock.now, plan: next });
        },
      };
      return shared;
    })[0],
    useDerivedValue: (get: () => unknown) => ({ value: get() }),
    useAnimatedStyle: (get: () => object) => get(),
    useAnimatedReaction: () => undefined,
    cancelAnimation: (shared: object) => mockMoving.delete(shared),
    withTiming: (to: number, { duration }: { duration: number }): Plan => ({ legs: [{ to, ms: duration }] }),
    withSequence: (...plans: Plan[]): Plan => ({ legs: plans.flatMap((plan) => plan.legs) }),
    withDelay: (_ms: number, plan: Plan) => plan,
    withRepeat: (plan: Plan): Plan => ({ ...plan, repeat: true }),
  };
});
jest.mock('react-native-worklets', () => ({ scheduleOnRN: (task: () => void) => task() }));

const metrics = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, right: 0, bottom: 0, left: 0 } };
let redraw = () => undefined as void;
/** Draws its content again on demand: the stand-in for Reanimated does not do so by itself. */
function Stage({ scene }: { scene: () => React.ReactElement }) {
  const [, again] = useState(0);
  useEffect(() => {
    redraw = () => again((n) => n + 1);
  });
  return scene();
}
const show = (scene: () => React.ReactElement, reducedMotion: boolean) => render(
  <SafeAreaProvider initialMetrics={metrics}>
    <ThemeProvider mode="light" reducedMotion={reducedMotion}><Stage scene={scene} /></ThemeProvider>
  </SafeAreaProvider>,
);
/** So many ms after the last thing that was done. */
const after = (ms: number) => act(async () => {
  mockClock.now += ms;
  redraw();
});

interface Node { type: string; props: { style?: unknown }; children: (Node | string)[] | null }
const nodes = (node: Node | Node[] | string | null): Node[] =>
  !node || typeof node === 'string' ? [] : Array.isArray(node) ? node.flatMap(nodes) : [node, ...(node.children ?? []).flatMap(nodes)];
const styles = () => nodes(screen.toJSON() as unknown as Node).map((n) => (StyleSheet.flatten(n.props.style as ViewStyle) ?? {}) as ViewStyle);
const moves = (style: ViewStyle) => (Array.isArray(style.transform) ? style.transform : []) as { scale?: number; translateX?: number }[];

beforeEach(() => {
  mockClock.now = 0;
  mockMoving.clear();
});

describe('the heart', () => {
  const said = jest.fn();
  function Heart({ first }: { first: boolean }) {
    const [on, setOn] = useState(first);
    return <FavoriteButton value={on} onChange={(next) => { said(next); setOn(next); }} />;
  }
  const heart = () => screen.getByRole('switch', { name: 'Favorite' });
  const tap = () => fireEvent.press(heart());
  const size = () => styles().flatMap(moves).find((move) => move.scale !== undefined)?.scale;
  const petals = () => styles().filter((s) => moves(s).some((move) => move.translateX !== undefined));
  const seen = () => petals().filter((s) => Number(s.opacity) > 0);
  const reach = () => Math.max(...petals().map((s) => Math.abs(moves(s).find((m) => m.translateX !== undefined)!.translateX!)));
  const FULL = 340;
  beforeEach(() => said.mockClear());

  it('shrinks, swells and rests again, and petals fly off and fade', async () => {
    await show(() => <Heart first={false} />, false);
    expect(size()).toBe(1);
    expect(seen()).toHaveLength(0);
    await tap();
    await after(80);
    expect(size()).toBeCloseTo(0.78);
    expect(seen()).toHaveLength(5);
    const near = reach();
    await after(130);
    expect(size()).toBeCloseTo(1.16);
    expect(reach()).toBeGreaterThan(near);
    await after(FULL - 210);
    expect(size()).toBeCloseTo(1);
    await after(550 - FULL);
    expect(seen()).toHaveLength(0);
    expect(heart()).toBeChecked();
  });

  it('sends no petals when it is switched off', async () => {
    await show(() => <Heart first />, false);
    await tap();
    for (const ms of [80, 130, 130]) {
      await after(ms);
      expect(seen()).toHaveLength(0);
    }
    expect(heart()).not.toBeChecked();
  });

  it('is right after two quick taps, and clears the petals of the first', async () => {
    await show(() => <Heart first={false} />, false);
    await tap();
    await after(60);
    expect(seen()).toHaveLength(5);
    await tap();
    expect(said.mock.calls).toEqual([[true], [false]]);
    expect(heart()).not.toBeChecked();
    await after(60);
    expect(seen()).toHaveLength(0);
    await after(FULL);
    expect(size()).toBeCloseTo(1);
  });

  it('only changes with reduced motion', async () => {
    await show(() => <Heart first={false} />, true);
    await tap();
    expect(heart()).toBeChecked();
    expect(mockMoving.size).toBe(0);
    for (const ms of [0, 80, 130]) {
      await after(ms);
      expect(size()).toBe(1);
      expect(petals()).toHaveLength(0);
    }
  });
});

describe('a placeholder', () => {
  const breath = () => styles().find((s) => s.height === 16)!.opacity;

  it('fades to half and back, on and on', async () => {
    await show(() => <Skeleton />, false);
    const seen = [breath()];
    for (let i = 0; i < 4; i++) {
      await after(450);
      seen.push(breath());
    }
    expect(seen).toEqual([1, 0.75, 0.5, 0.75, 1]);
    await after(900);
    expect(breath()).toBe(0.5);
  });

  it('stands still with reduced motion', async () => {
    await show(() => <Skeleton />, true);
    expect(mockMoving.size).toBe(0);
    for (const ms of [0, 450, 450]) {
      await after(ms);
      expect(breath()).toBe(1);
    }
  });

  it('stops when it leaves', async () => {
    await show(() => <Skeleton />, false);
    expect(mockMoving.size).toBe(1);
    await screen.unmount();
    expect(mockMoving.size).toBe(0);
  });
});

/** It says "I was touched" and does not move, so it is the same in both cases. */
describe.each([['with motion', false], ['with reduced motion', true]])('a button %s', (_name, reducedMotion) => {
  it('is darker while it is held, and only then', async () => {
    const onPress = jest.fn();
    await show(() => <Button label="Seal" onPress={onPress} />, reducedMotion);
    const button = () => screen.getByRole('button', { name: 'Seal' });
    const look = () => StyleSheet.flatten(button().props.style as ViewStyle);
    const touch = { nativeEvent: { pageX: 5, pageY: 5, touches: [], changedTouches: [] }, persist: () => undefined, currentTarget: { measure: () => undefined } };
    expect(look()!.backgroundColor).toBe(lightColors.primary);
    await fireEvent(button(), 'responderGrant', touch);
    await act(async () => new Promise((done) => setTimeout(done, 150)));
    expect(look()!.backgroundColor).toBe(lightColors.primaryPressed);
    expect(look()!.transform).toBeUndefined();
    expect(mockMoving.size).toBe(0);
    await fireEvent(button(), 'responderRelease', touch);
    await act(async () => new Promise((done) => setTimeout(done, 200)));
    expect(look()!.backgroundColor).toBe(lightColors.primary);
    expect(onPress).toHaveBeenCalledTimes(1);
  });
});
