import { act, render as renderTree, screen as shown } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import { StyleSheet, type ViewStyle } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ToastProvider } from '@/ui/components';
import { ThemeProvider } from '@/ui/theme';

const metrics = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, right: 0, bottom: 0, left: 0 } };

type Node = string | { props: Record<string, unknown>; children: Node[] | null };

/** Everything that the screen shows or that a screen reader says. */
export function said(): string {
  const words: string[] = [];
  const visit = (node: Node | Node[] | null) => {
    if (node === null) return;
    if (typeof node === 'string') words.push(node);
    else if (Array.isArray(node)) node.forEach(visit);
    else {
      for (const key of ['accessibilityLabel', 'aria-label', 'accessibilityHint', 'placeholder', 'value']) {
        const text = node.props[key];
        if (typeof text === 'string') words.push(text);
      }
      visit(node.children);
    }
  };
  visit(shown.toJSON() as Node | null);
  return words.join(' | ');
}

/** Two taps in the same moment, before the screen can change. */
export async function tapTwice(name: string) {
  const tap = shown.getByRole('button', { name }).props.onClick as (event: object) => void;
  const event = { nativeEvent: {}, persist: () => undefined, stopPropagation: () => undefined, preventDefault: () => undefined };
  await act(async () => {
    tap(event);
    tap(event);
  });
}

/** Whether a finger on it reaches it: nothing around it turns touches away. */
export function takesTouch(element: ReturnType<typeof shown.getByRole>): boolean {
  for (let at: typeof element | null = element; at; at = at.parent) {
    if (StyleSheet.flatten(at.props.style as ViewStyle | undefined)?.pointerEvents === 'none') return false;
  }
  return true;
}

/** One screen for the runtime that the test has set up itself. */
export async function render(screen: ReactElement) {
  await renderTree(
    <SafeAreaProvider initialMetrics={metrics}>
      <ThemeProvider mode="light" reducedMotion>
        <ToastProvider>{screen}</ToastProvider>
      </ThemeProvider>
    </SafeAreaProvider>,
  );
  await act(async () => undefined);
}
