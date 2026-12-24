/**
 * Signing out with the real sign-in library, over a made-up key store and network. Two things must never happen: somebody comes back
 * signed in after signing out, or a person who has just signed in is signed out by what the last one left running.
 */
import { createAuth } from '@/data/auth';
import { createSupabase } from '@/data/client';
import { ChunkedStore, type KeyValue } from '@/data/secureStore';
import { Vault, type DatabaseFiles } from '@/data/vault';
import { Runtime } from '@/state/runtime';

import { ANA, BEN, makeRuntime, tick, until } from './helpers';

const SESSION = 'thenote.session';
const names: Record<string, string> = { [ANA]: 'ana', [BEN]: 'ben' };
const base64 = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
const never = () => new Promise<never>(() => undefined);
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
type Answer = (path: string, init?: RequestInit) => Promise<Response> | null;

const real = globalThis.fetch;
const running: { end: () => void }[] = [];
beforeEach(() => jest.spyOn(console, 'error').mockImplementation(() => undefined));
afterEach(() => {
  for (const app of running.splice(0)) app.end();
  globalThis.fetch = real;
  jest.restoreAllMocks();
});

/** One phone. What is stored survives; `launch` starts the app anew. */
function phone() {
  const t = makeRuntime();
  t.server.add(ANA);
  t.server.add(BEN);
  const store = new ChunkedStore(t.keys);
  const accepted = new Set<string>();
  const ended: string[] = [];
  const network: { answer: Answer } = { answer: () => null };
  /** The write that ends the app, or fails. */
  const at = { writes: 0, end: Infinity, fail: Infinity };
  /** Milliseconds that every access to the key store takes. */
  const slow = { ms: 0 };
  /** Seconds that the phone's clock is ahead of the server's. */
  const clock = { ahead: 0 };
  let serial = 0;
  let sessions = 0;

  /** Without a session it is a new sign-in. */
  const issue = (id: string, seconds = 3600, session_id = `s${++sessions}`) => {
    const exp = Math.floor(Date.now() / 1000) - clock.ahead + seconds;
    const refresh_token = `${id} ${++serial} ${session_id}`;
    accepted.add(refresh_token);
    return {
      access_token: `${base64({ alg: 'HS256', typ: 'JWT' })}.${base64({ sub: id, exp, serial, session_id })}.c2ln`, token_type: 'bearer', expires_in: seconds,
      expires_at: exp, refresh_token, user: { id, email: `${names[id]}@example.test`, aud: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: '' },
    };
  };
  const caller = (init?: RequestInit) => {
    const [, body] = new Headers(init?.headers).get('authorization')!.slice(7).split('.');
    return (JSON.parse(Buffer.from(body!, 'base64url').toString()) as { sub: string }).sub;
  };
  globalThis.fetch = async (input, init) => {
    const path = String(input).replace('https://server.test', '');
    const own = network.answer(path, init);
    if (own) return own;
    const body = (init?.body ? JSON.parse(init.body as string) : {}) as Record<string, string>;
    if (path.startsWith('/auth/v1/verify')) return json(issue(body.email!.startsWith('ben') ? BEN : ANA));
    if (path.startsWith('/auth/v1/user')) return json(issue(caller(init)).user);
    if (path.startsWith('/auth/v1/token')) {
      const [id, , session] = body.refresh_token!.split(' ');
      return accepted.delete(body.refresh_token!) ? json(issue(id!, 3600, session)) : json({ code: 'refresh_token_not_found', message: '' }, 400);
    }
    if (path.startsWith('/auth/v1/logout')) {
      const scope = path.split('scope=')[1];
      ended.push(names[caller(init)]! + (scope === 'local' ? '' : ` ${scope}`));
      return new Response(null, { status: 204 });
    }
    return json(await t.server.rpcFor(caller(init))(path.replace('/rest/v1/rpc/', ''), body));
  };

  const launch = () => {
    let dead = false;
    const written = <A extends unknown[]>(write: (...values: A) => Promise<void>) => async (...values: A) => {
      if (dead || ++at.writes === at.end) {
        dead = true;
        return never();
      }
      if (at.writes === at.fail) throw new Error('key store busy');
      if (slow.ms) await tick(slow.ms);
      return write(...values);
    };
    const keys: KeyValue = {
      get: async (key) => {
        if (slow.ms) await tick(slow.ms);
        return dead ? never() : t.keys.get(key);
      },
      set: written((key: string, value: string) => t.keys.set(key, value)), remove: written((key: string) => t.keys.remove(key)),
    };
    const files: DatabaseFiles = { open: (name, key) => t.files.open(name, key), remove: written((name: string) => t.files.remove(name)) };
    const session = new ChunkedStore(keys);
    const auth = createAuth(createSupabase('https://server.test', 'sb_publishable_test', session), session);
    const runtime = new Runtime({ ...t.deps, auth, vault: new Vault(keys, files, () => String(++serial).padStart(64, '0')), deviceStore: keys });
    const app = {
      runtime, auth,
      end: () => { dead = true; runtime.stop(); auth.setActive(false); },
      shows: () => { const { state, userId } = runtime.store.getState().session; return `${state} ${names[userId ?? ''] ?? ''}`.trim(); },
      signIn: async (name: string) => app.runtime.signedIn(await auth.verifyCode(`${name}@example.test`, '12345678')),
    };
    running.push(app);
    return app;
  };
  const signedInAs = async () => {
    const raw = await store.get(SESSION);
    return raw && names[(JSON.parse(raw) as { user: { id: string } }).user.id];
  };
  /** Ana is signed in; with `expired`, her token has to be renewed before the server takes it. */
  const begin = async (expired = false) => {
    await store.set(SESSION, JSON.stringify(issue(ANA)));
    const app = launch();
    await app.runtime.start();
    await until(() => app.shows() === 'ready ana', 'ready');
    await tick(10);
    if (expired) await store.set(SESSION, JSON.stringify(issue(ANA, -100, 's1')));
    return app;
  };
  /** Holds the first such request until `go`, then answers it with `reply`, or as the server would. */
  const hold = (method: string, start: string, reply: () => Promise<Response> | null = () => null) => {
    const held = { count: 0, go: () => {} };
    const wait = new Promise<void>((done) => { held.go = done; });
    network.answer = (path, init) => {
      if (init?.method !== method || !path.startsWith(start) || held.count++) return null;
      return wait.then(() => reply() ?? fetch(`https://server.test${path}`, init));
    };
    return held;
  };
  return { ...t, at, slow, clock, network, ended, launch, begin, signedInAs, hold, store, issue };
}

describe.each([['a fresh', false], ['an expired', true]])('with %s token', (_, expired) => {
  it.each(['end', 'fail'] as const)('nobody comes back, whichever write is the last or fails (%s)', async (how) => {
    let writes = 0;
    // The very first write takes the session away. Ended before that, the app has done nothing yet.
    for (let n = how === 'end' ? 2 : 1; ; n++) {
      const t = phone();
      const app = await t.begin(expired);
      Object.assign(t.at, { writes: 0, [how]: n });
      await Promise.race([app.runtime.leave(), until(() => t.at.writes >= n).then(() => tick(5))]);
      if (t.at.writes < n) break;
      writes = n;
      app.end();
      t.at.end = t.at.fail = Infinity;
      const again = t.launch();
      await again.runtime.start();
      expect([n, again.shows(), await t.signedInAs(), t.files.files.size]).toEqual([n, 'signedOut', null, 0]);
      expect([...t.keys.values.keys()].filter((key) => /session|dbkey|accounts|wiping/.test(key))).toEqual([]);
    }
    expect(writes).toBeGreaterThan(5);
  });

  it('needs no connection, and tells the server when there is one', async () => {
    const off = phone();
    const app = await off.begin(expired);
    off.network.answer = () => never();
    await app.runtime.leave();
    expect([app.shows(), await off.signedInAs(), off.files.files.size]).toEqual(['signedOut', null, 0]);
    const on = phone();
    await (await on.begin(expired)).runtime.leave();
    await until(() => on.ended.length > 0, 'the server knows');
    expect(on.ended).toEqual(['ana']);
  });
});

describe.each(['ana', 'ben'])('%s signs in while the server is still being told', (name) => {
  it.each([
    ['is refused', () => Promise.resolve(json({ code: 'refresh_token_not_found', message: '' }, 400))],
    ['gets lost', () => Promise.reject(new TypeError('Network request failed'))],
    ['succeeds', () => null],
  ])('and stays, when the renewal of the old token %s', async (how, outcome) => {
    const t = phone();
    const app = await t.begin(true);
    const held = t.hold('POST', '/auth/v1/token', outcome);
    const leaving = app.runtime.leave();
    await until(() => held.count > 0, 'renewal');
    await app.signIn(name);
    held.go();
    await leaving;
    await tick(50);
    if (how === 'succeeds') expect(t.ended).toEqual(['ana']); // the renewal did succeed
    expect([app.shows(), await t.signedInAs()]).toEqual([`ready ${name}`, name]);
    app.end();
    const again = t.launch();
    await again.runtime.start();
    expect(again.shows()).toBe(`ready ${name}`);
  });
});

it('a token renewed at the very moment of signing out brings nobody back', async () => {
  const back: number[] = [];
  let renewed = 0;
  for (let ms = 0; ms <= 60; ms += 4) {
    const t = phone();
    const app = await t.begin();
    t.slow.ms = 2;
    const renewal = app.auth.refresh().then((done) => { if (done) renewed++; }, () => undefined);
    await tick(ms);
    await app.runtime.leave();
    await renewal;
    await tick(20);
    if (await t.signedInAs()) back.push(ms);
    app.end();
  }
  expect(back).toEqual([]);
  expect(renewed).toBeGreaterThan(0); // some were in time, so the moment in between was among them
}, 60_000);

it.each([null, 'ana', 'ben'])('nor does one whose renewal began at that moment and is answered later (meanwhile: %s)', async (next) => {
  const back: unknown[] = [];
  let renewals = 0;
  for (let ms = 0; ms <= 30; ms++) {
    const t = phone();
    const app = await t.begin();
    t.slow.ms = 2;
    const held = t.hold('POST', '/auth/v1/token');
    const leaving = app.runtime.leave();
    await tick(ms);
    const renewal = app.auth.refresh().catch(() => undefined);
    await leaving;
    t.slow.ms = 0;
    if (next) await app.signIn(next);
    const mine = await t.store.get(SESSION);
    renewals += held.count;
    held.go();
    await renewal;
    await tick(20);
    if (await t.store.get(SESSION) !== mine) back.push([ms, await t.signedInAs()]);
    app.end();
  }
  expect(back).toEqual([]);
  expect(renewals).toBeGreaterThan(0);
}, 60_000);

it('asking for the codes with a clock that runs two hours fast keeps the person signed in', async () => {
  const t = phone();
  const app = await t.begin();
  t.clock.ahead = 7200;
  await t.store.set(SESSION, JSON.stringify(t.issue(ANA, 3600, 's1')));
  await app.auth.requestEmailChange('new@example.test');
  expect(await app.auth.refresh()).toBe(true);
});

it.each([[null, 'signedOut'], ['ben', 'ready ben']])('a code to confirm who it is, answered after signing out, signs nobody in (meanwhile: %s)', async (next, shows) => {
  const t = phone();
  const app = await t.begin();
  const held = t.hold('POST', '/auth/v1/verify');
  const confirming = app.signIn('ana').then(() => 'confirmed', (error: { code: string }) => error.code);
  await until(() => held.count > 0, 'the code is on its way');
  await app.runtime.leave();
  if (next) await app.signIn(next);
  held.go();
  expect(await confirming).toBe('not_signed_in');
  await tick(50);
  expect([app.shows(), await t.signedInAs()]).toEqual([shows, next]);
});

describe('a change of address whose answer comes late', () => {
  const change = { newEmail: 'new@example.test', oldCode: '11111111', newCode: '22222222' };
  it.each([[null, 'signedOut'], ['ben', 'ready ben']])('signs nobody in again (meanwhile: %s)', async (next, shows) => {
    const t = phone();
    const app = await t.begin();
    const held = t.hold('POST', '/auth/v1/verify');
    const changing = app.auth.confirmEmailChange(change).then(() => 'changed', (error: { code: string }) => error.code);
    await until(() => held.count > 0, 'the code is on its way');
    await app.runtime.leave();
    if (next) await app.signIn(next);
    held.go();
    expect(await changing).toBe('not_signed_in');
    await tick(50);
    expect(t.ended).toEqual(['ana', 'ana']); // the session she left, and the one that came too late
    expect([app.shows(), await t.signedInAs()]).toEqual([shows, next]);
  });
  it.each([[null, 'signedOut'], ['ben', 'ready ben']])('signs nobody in again when only the codes were asked for (meanwhile: %s)', async (next, shows) => {
    const t = phone();
    const app = await t.begin();
    const held = t.hold('PUT', '/auth/v1/user');
    const asking = app.auth.requestEmailChange('new@example.test');
    await until(() => held.count > 0, 'the request is on its way');
    await app.runtime.leave();
    if (next) await app.signIn(next);
    held.go();
    await asking;
    await tick(50);
    expect([app.shows(), await t.signedInAs()]).toEqual([shows, next]);
  });
  it('does not sign out the other devices of the next person when the first try got lost', async () => {
    const t = phone();
    const app = await t.begin();
    const held = t.hold('POST', '/auth/v1/logout?scope=others', () => Promise.reject(new TypeError('Network request failed')));
    const changing = app.auth.confirmEmailChange({ ...change, newEmail: 'ana@example.test' });
    await until(() => held.count > 0, 'the others are being signed out');
    await app.runtime.leave();
    await app.signIn('ben');
    held.go();
    await changing;
    await tick(50);
    expect(t.ended).toEqual(['ana']);
    expect([app.shows(), await t.signedInAs()]).toEqual(['ready ben', 'ben']);
  });
  it('keeps the person signed in when nobody left', async () => {
    const t = phone();
    const app = await t.begin();
    expect(await app.auth.confirmEmailChange(change)).toEqual({ user: { id: ANA, email: 'new@example.test' }, othersSignedOut: true });
    expect([app.shows(), await t.signedInAs()]).toEqual(['ready ana', 'ana']);
  });
});
