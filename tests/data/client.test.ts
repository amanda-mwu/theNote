import { createSupabase } from '@/data/client';

const storage = { get: async () => null, set: async () => undefined, remove: async () => undefined };
const sent = jest.fn(async (_input: unknown, _init?: RequestInit) => new Response('[]', { status: 200, headers: { 'content-type': 'application/json' } }));
const real = globalThis.fetch;
beforeEach(() => {
  sent.mockClear();
  globalThis.fetch = sent as unknown as typeof fetch;
});
afterEach(() => {
  globalThis.fetch = real;
  Reflect.deleteProperty(globalThis, 'document');
});

/** One request of each kind, by the app's client and by the one for a second sign-in. */
async function ask(browser = false) {
  const client = createSupabase('https://server.test', 'sb_publishable_test', storage);
  const both = [client, client.temporary()];
  if (browser) Object.assign(globalThis, { document: {} }); // not before: the clients would open what only a browser has
  for (const c of both) {
    await c.rpc('sync', {});
    await c.auth.signInWithOtp({ email: 'a@b.test' });
    await c.auth.getUser('token');
  }
  return sent.mock.calls.map(([, init]) => ({ method: init?.method, headers: new Headers(init?.headers), cookies: init?.credentials }));
}

it('asks that no reply is kept on the phone, and loses nothing else', async () => {
  const requests = await ask();
  expect(requests.map((r) => r.method).sort()).toEqual(['GET', 'GET', 'POST', 'POST', 'POST', 'POST']);
  expect(requests.map((r) => r.headers.get('cache-control'))).toEqual(Array(6).fill('no-store'));
  expect(requests.map((r) => r.cookies)).toEqual(Array(6).fill('omit'));
  const kinds = requests.map((r) => [r.method, r.headers.get('authorization'), r.headers.get('content-type')?.split(';')[0]]);
  const one = [
    ['POST', 'Bearer sb_publishable_test', 'application/json'],
    ['POST', 'Bearer sb_publishable_test', 'application/json'],
    ['GET', 'Bearer token', undefined], // nothing in it, so no kind
  ];
  expect(kinds).toEqual([...one, ...one]);
  expect(requests.map((r) => r.headers.get('apikey'))).toEqual(Array(6).fill('sb_publishable_test'));
});

it('leaves the header out in the browser preview', async () => {
  expect((await ask(true)).map((r) => r.headers.get('cache-control'))).toEqual(Array(6).fill(null));
});
