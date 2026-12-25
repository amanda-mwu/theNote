/** A dialog or sheet that leaves under a finger costs the next tap: the phone never tells the app that the finger is gone. */
import '../people/natives';

import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { useEffect } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ConfirmDialog, Sheet } from '@/ui/components';
import { ThemeProvider } from '@/ui/theme';

const metrics = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, right: 0, bottom: 0, left: 0 } };
const nothing = () => undefined;
const built = jest.fn();
function Inside() {
  useEffect(() => built(), []);
  return null;
}
const page = (kind: 'dialog' | 'sheet', visible: boolean, reducedMotion: boolean) => (
  <SafeAreaProvider initialMetrics={metrics}>
    <ThemeProvider mode="light" reducedMotion={reducedMotion}>
      {kind === 'sheet' ? <Sheet visible={visible} title="Sure?" onClose={nothing}><Inside /></Sheet>
        : <ConfirmDialog visible={visible} title="Sure?" message="Really." confirmLabel="Yes" onConfirm={nothing} onCancel={nothing}><Inside /></ConfirmDialog>}
    </ThemeProvider>
  </SafeAreaProvider>
);
const title = () => screen.queryByText('Sure?', { includeHiddenElements: true });
const finger = async (name: 'touchStart' | 'touchEnd' | 'touchCancel', ...left: number[]) => {
  const on = title();
  if (on) await fireEvent(on, name, { nativeEvent: { touches: left.map((identifier) => ({ identifier })) } });
};
const wait = (ms: number) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });

beforeEach(() => { jest.useFakeTimers(); built.mockClear(); });
afterEach(() => { jest.useRealTimers(); });

describe.each([['dialog', false], ['dialog', true], ['sheet', false], ['sheet', true]] as const)('a %s, animations off: %s', (kind, reducedMotion) => {
  const close = async (down: boolean) => {
    const { rerender } = await render(page(kind, true, reducedMotion));
    await wait(1000);
    if (down) await finger('touchStart', 1);
    await rerender(page(kind, false, reducedMotion));
    await wait(500);
    return { rerender };
  };

  it('leaves at once without a finger', async () => {
    await close(false);
    expect(title()).toBeNull();
  });

  it.each(['touchEnd', 'touchCancel'] as const)('waits for the last finger (%s)', async (end) => {
    await close(true);
    expect(title()).not.toBeNull();
    await finger(end, 2);
    expect(title()).not.toBeNull();
    await finger(end);
    expect(title()).toBeNull();
  });

  it('leaves anyway when the phone never tells, and forgets that finger', async () => {
    const { rerender } = await close(true);
    expect(title()).not.toBeNull();
    await wait(700);
    expect(title()).toBeNull();
    await rerender(page(kind, true, reducedMotion));
    await wait(1000);
    await rerender(page(kind, false, reducedMotion));
    await wait(500);
    expect(title()).toBeNull();
  });

  it('stays as it is when it is opened again meanwhile', async () => {
    const { rerender } = await render(page(kind, true, reducedMotion));
    await finger('touchStart', 1);
    await rerender(page(kind, false, reducedMotion));
    await wait(500);
    await rerender(page(kind, true, reducedMotion));
    await wait(2000);
    await finger('touchEnd');
    expect(title()).not.toBeNull();
    expect(built).toHaveBeenCalledTimes(1);
  });
});
