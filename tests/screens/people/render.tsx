import { act, render } from '@testing-library/react-native';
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
  /** Answers of server functions that the fake server doesn't know. */
  replies?: Record<string, unknown>;
  signedOut?: boolean;
}

/** One person, signed in unless told otherwise, looking at one screen. */
export async function show(screen: ReactElement, { band = 'adult', account = {}, replies = {}, signedOut = false }: Options = {}) {
  const server = new FakeServer();
  const plain = server.rpcFor;
  server.rpcFor = (user) => async (name, args) => {
    const reply = await plain(user)(name, args);
    return name in replies ? replies[name] : reply;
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
