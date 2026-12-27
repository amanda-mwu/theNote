import Constants from 'expo-constants';
import { addNetworkStateListener, getNetworkStateAsync } from 'expo-network';
import { AppState as SystemState } from 'react-native';

import { createAuth } from '@/data/auth';
import { captcha } from '@/data/captcha';
import { createSupabase } from '@/data/client';
import { assertConfig, config } from '@/data/config';
import { ageSignal } from '@/data/platform/ageRange';
import { device } from '@/data/platform/device';
import { databaseFiles } from '@/data/platform/files';
import { keychain } from '@/data/platform/keychain';
import { mailbox } from '@/data/platform/mailbox';
import { reminders } from '@/data/platform/notifications';
import { ChunkedStore } from '@/data/secureStore';
import { Vault } from '@/data/vault';

import { Runtime } from './runtime';

function create(): Runtime {
  assertConfig();
  const session = new ChunkedStore(keychain);
  return new Runtime({
    auth: createAuth(createSupabase(config.supabaseUrl, config.supabaseKey, session), session, {
      reviewEmail: config.reviewEmail,
      ...(config.captchaSiteKey ? { captcha: () => captcha.token() } : {}),
    }),
    vault: new Vault(keychain, databaseFiles, device.randomKey),
    deviceStore: keychain,
    reminders,
    mailbox,
    version: Constants.expoConfig?.version ?? '',
    ageSignal,
    isFirstLaunch: device.isFirstLaunch,
    markLaunched: device.markLaunched,
    now: Date.now,
    random: Math.random,
    uuid: device.uuid,
    setTimer: (task, ms) => {
      const timer = setTimeout(task, ms);
      return () => clearTimeout(timer);
    },
  });
}

let runtime: Runtime | null = null;

/** The one runtime of the app, made on first use. */
export const app = (): Runtime => (runtime ??= create());

/** Tests put their own runtime here. */
export function setAppForTests(next: Runtime | null) {
  runtime = next;
}

/** Opens the account and follows the system: foreground, background and connection. */
export function startApp(): () => void {
  const current = app();
  const online = (state: { isConnected?: boolean }) => current.setOnline(state.isConnected !== false);
  const system = SystemState.addEventListener('change', (state) => {
    if (state === 'active' || state === 'background') current.setActive(state === 'active');
  });
  const network = addNetworkStateListener(online);
  void getNetworkStateAsync()
    .then(online, () => undefined)
    .then(() => current.start())
    .then(() => current.auth.setActive(true));
  return () => {
    system.remove();
    network.remove();
    current.stop();
  };
}
