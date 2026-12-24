import { Platform } from 'react-native';

import { createSupabase } from '@/data/client';

const storage = { get: async () => null, set: async () => undefined, remove: async () => undefined };
const sent = jest.fn(async (_input: unknown, _init?: RequestInit) => new Response('[]', { status: 200, headers: { 'content-type': 'application/json' } }));
const real = { fetch: globalThis.fetch, os: Platform.OS };
beforeEach(() => {
  sent.mockClear();
  globalThis.fetch = sent as unknown as typeof fetch;
});
afterEach(() => {
  globalThis.fetch = real.fetch;
  Object.assign(Platform, { OS: real.os });
});

/** One request of each kind, by the app's client and by the one for a second sign-in. */
async function ask() {
  const client = createSupabase('https://server.test', 'sb_publishable_test', storage);
  for (const c of [client, client.temporary()]) {
    await c.rpc('sync', {});
    await c.auth.signInWithOtp({ email: 'a@b.test' });
    await c.auth.getUser('token');
  }
  return sent.mock.calls.map(([, init]) => ({ method: init?.method, headers: new Headers(init?.headers) }));
}

it('asks that no reply is kept on the phone, and loses nothing else', async () => {
  const requests = await ask();
  expect(requests.map((r) => r.method).sort()).toEqual(['GET', 'GET', 'POST', 'POST', 'POST', 'POST']);
  expect(requests.map((r) => r.headers.get('cache-control'))).toEqual(Array(6).fill('no-store'));
  expect(requests.map((r) => r.headers.get('apikey'))).toEqual(Array(6).fill('sb_publishable_test'));
});

it('leaves the header out in the browser preview', async () => {
  Object.assign(Platform, { OS: 'web' });
  expect((await ask()).map((r) => r.headers.get('cache-control'))).toEqual(Array(6).fill(null));
});
