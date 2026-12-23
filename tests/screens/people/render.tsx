import { act, fireEvent, render, screen as shown } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import type { Account, AgeBand } from '@/domain/types';
import { setAppForTests } from '@/state/app';
import { ToastProvider } from '@/ui/components';
import { ThemeProvider } from '@/ui/theme';

import { ANA, BEN, FakeServer, makeRuntime } from '../../data/helpers';

const metrics = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, right: 0, bottom: 0, left: 0 } };

interface Options {
  band?: AgeBand;
  account?: Partial<Account>;
  /** Answers of server functions in place of the fake server's: a value, or a function of the arguments and of its reply. */
  replies?: Record<string, unknown>;
  signedOut?: boolean;
}

export const press = (name: string | RegExp) => fireEvent.press(shown.getByRole('button', { name }));

/** One person, signed in unless told otherwise, looking at one screen. */
export async function show(screen: ReactElement, { band = 'adult', account = {}, replies = {}, signedOut = false }: Options = {}) {
  const server = new FakeServer();
  const plain = server.rpcFor;
  server.rpcFor = (user) => async (name, args) => {
    const reply = await plain(user)(name, args);
    if (!(name in replies)) return reply;
    const own = replies[name];
    return typeof own === 'function' ? (own as (a: unknown, r: unknown) => unknown)(args, reply) : own;
  };
  const t = makeRuntime(server);
  Object.assign(server.add(ANA, band).account, account);
  server.add(BEN);
  if (!signedOut) t.auth.user = { id: ANA, email: 'ana@example.test' };
  setAppForTests(t.runtime);
  await t.runtime.start();
  if (!signedOut) await t.runtime.scope().sync();
  await render(
    <SafeAreaProvider initialMetrics={metrics}>
      <ThemeProvider mode="light" reducedMotion>
        <ToastProvider>{screen}</ToastProvider>
      </ThemeProvider>
    </SafeAreaProvider>,
  );
  await act(async () => undefined);
  return t;
}
