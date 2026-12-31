/** iPhone: what the app does so that the widget can look for new letters by itself. The widget's own half is tried by tools/widget/check.swift. */
import { createAuth } from '@/data/auth';
import { createSupabase } from '@/data/client';
import { writeSetting } from '@/data/settings';
import type { AgeBand, Letter } from '@/domain/types';

import { ANA, BEN, FakeServer, makeLetter, makeRuntime, MemoryStore, tick, until } from './helpers';

const user = { id: ANA, email: 'ana@example.com' };
const ben = { id: BEN, email: 'ben@example.com' };
const mailIn = (record: string | null) => (record === null ? null : (JSON.parse(record) as { mail: string }).mail);

/** The app on an iPhone. `phone` is what lies there; `log` what the app did, in order. */
function iphone() {
  const server = new FakeServer();
  const t = makeRuntime(server);
  const phone = {
    onHomeScreen: true, held: null as { key: string; session: string } | null, record: null as string | null, ask: false,
    /** What the widget heard. */
    look: null as string | null, stuck: false, log: [] as string[],
  };
  Object.assign(t.mailbox, {
    looks: {
      state: async () => ({ onHomeScreen: phone.onHomeScreen, session: phone.held?.session ?? null, key: phone.held?.key ?? null, record: phone.record, ask: phone.ask }),
      allow(key: string, session: string) {
        phone.held = { key, session };
        phone.log.push(`allow ${session}`);
      },
    },
    show(record: string, _mayCheck: boolean, mayAsk: boolean) {
      Object.assign(phone, { record, ask: mayAsk, look: null });
      phone.log.push(`show ${mailIn(record)}${mayAsk ? '' : ', closed gate'}`);
    },
    clear() {
      Object.assign(phone, { record: null, ask: false, look: null });
      phone.log.push('clear');
      if (phone.stuck) throw new Error('the key is still there');
      phone.held = null;
    },
  });
  const keys = () => server.calls.filter(({ name }) => name === 'create_mailbox_key');
  const sync = async () => {
    await t.state().scope!.sync({ fresh: true });
    await tick(20);
  };
  return { ...t, phone, keys, sync };
}
async function opened(letters: Letter[] = [], band?: AgeBand, set: (phone: ReturnType<typeof iphone>['phone']) => void = () => undefined) {
  const t = iphone();
  t.server.add(ANA, band, letters);
  t.server.add(BEN);
  t.auth.user = user;
  set(t.phone);
  await t.runtime.start();
  await until(() => t.state().sync.lastSyncedAt !== null, 'the first sync');
  await tick(30);
  t.phone.log.length = 0;
  return t;
}

describe('the key of the widget', () => {
  it('is fetched once, for the sign-in on this phone', async () => {
    const t = await opened();
    expect(t.phone).toMatchObject({ held: { session: 's1' }, ask: true });
    expect(t.phone.held!.key).toMatch(/^[0-9a-f]{64}$/);
    await t.sync();
    t.server.put(ANA, makeLetter());
    await t.sync();
    expect(t.keys().map(({ user: who, args }) => [who, args])).toEqual([[ANA, { p_old: null }]]);
  });

  it('only for somebody who has the mailbox on the home screen', async () => {
    const t = await opened([], 'teen', (phone) => (phone.onHomeScreen = false));
    expect(t.keys()).toHaveLength(0);
    t.phone.onHomeScreen = true;
    await t.sync();
    expect(t.phone.held?.session).toBe('s1');
  });

  it.each(['child', undefined])('never for the age %s, and the one that is there goes', async (band) => {
    const child = await opened([makeLetter()], 'child');
    expect(child.keys()).toHaveLength(0);
    expect(child.phone).toMatchObject({ held: null, ask: false });

    const t = await opened([makeLetter()], 'teen');
    expect(t.phone.held).not.toBeNull();
    Object.assign(t.server.mailboxes.get(ANA)!.account.profile, { age_band: band });
    await t.sync();
    expect(t.phone).toMatchObject({ held: null, ask: false });
    expect(mailIn(t.phone.record)).toBe('note');
    expect(t.keys()).toHaveLength(1);
  });

  it('is replaced at once when the same person signs in again or changes the address', async () => {
    const t = await opened([makeLetter()]);
    for (const [session, email] of [['s2', user.email], ['s3', 'new@example.com']] as const) {
      const old = t.phone.held!.key;
      t.phone.log.length = 0;
      t.auth.signInId = session;
      await t.runtime.signedIn({ id: ANA, email });
      await until(() => t.phone.held?.session === session, 'the new key');
      expect(t.phone.log.slice(0, 2)).toEqual(['clear', 'show note']);
      expect(t.phone.held!.key).not.toBe(old);
      expect(t.keys().at(-1)!.args).toEqual({ p_old: old });
    }
  });

  it('of another sign-in that cannot be deleted lets no record lie beside it', async () => {
    const t = await opened([makeLetter()]);
    t.phone.stuck = true;
    t.auth.signInId = 's2';
    await t.sync();
    await t.sync();
    expect(t.phone.record).toBeNull();
    expect(t.phone.log).not.toContain('show note');
    expect(t.keys()).toHaveLength(1);
    t.phone.stuck = false;
    await t.sync();
    expect(mailIn(t.phone.record)).toBe('note');
    await until(() => t.phone.held?.session === 's2', 'the new key');
  });

  it('nor does one that says nothing about itself', async () => {
    const t = await opened([makeLetter()], 'adult', (phone) => {
      phone.held = { key: 'k', session: 'of somebody else' };
      phone.stuck = true;
    });
    expect(t.phone.record).toBeNull();
    const looks = t.mailbox.looks!;
    const state = looks.state;
    looks.state = async () => Promise.reject(new Error('the Keychain'));
    t.phone.stuck = false;
    await t.sync();
    expect(t.phone.record).toBeNull();
    looks.state = state;
    await t.sync();
    expect(mailIn(t.phone.record)).toBe('note');
  });

  it.each(['signs out', 'leaves the phone to Ben', 'signs in again'])('is dropped if it comes after somebody %s', async (what) => {
    const t = iphone();
    t.server.add(ANA);
    t.server.add(BEN);
    t.auth.user = user;
    const answer = t.server.hold('create_mailbox_key');
    await t.runtime.start();
    await until(() => t.keys().length === 1, 'the question');
    if (what === 'signs in again') {
      t.auth.signInId = 's2';
      await t.runtime.signedIn(user);
    } else {
      await t.runtime.leave();
      if (what !== 'signs out') {
        t.auth.signInId = 's2';
        t.auth.signIn(ben);
        await until(() => t.state().session.userId === BEN && t.state().session.state === 'ready', 'Ben');
      }
    }
    await tick(20);
    answer();
    await tick(40);
    expect(t.phone.log).not.toContain('allow s1');
    if (what === 'signs out') expect(t.phone).toMatchObject({ held: null, record: null });
    else {
      await t.sync();
      expect(t.phone.held?.session).toBe('s2');
    }
  });

  it('is not dropped only because something else changed, and never fetched twice at once', async () => {
    const t = iphone();
    t.server.add(ANA);
    t.auth.user = user;
    const answer = t.server.hold('create_mailbox_key');
    await t.runtime.start();
    await until(() => t.keys().length === 1, 'the question');
    for (let i = 0; i < 3; i++) {
      t.server.put(ANA, makeLetter());
      await t.sync();
    }
    answer();
    await until(() => t.phone.held !== null, 'the key');
    expect(t.keys()).toHaveLength(1);
  });

  it('that comes between signing out and the end of the session on the phone is dropped, too', async () => {
    const t = iphone();
    t.server.add(ANA);
    t.auth.user = user;
    const answer = t.server.hold('create_mailbox_key');
    await t.runtime.start();
    await until(() => t.keys().length === 1, 'the question');
    let end: () => void = () => undefined;
    t.auth.signOut = () => new Promise<undefined>((resolve) => (end = () => { t.auth.user = null; resolve(undefined); }));
    const leaving = t.runtime.leave();
    answer();
    await tick(30);
    expect(t.phone).toMatchObject({ held: null, record: null });
    end();
    await leaving;
  });

  it('that does not come is asked for again after the next sync, and nobody notices', async () => {
    const t = iphone();
    t.server.add(ANA, 'adult', [makeLetter()]);
    t.server.failNext('create_mailbox_key', 'unknown', 'offline', 'not_allowed');
    t.auth.user = user;
    await t.runtime.start();
    await until(() => t.keys().length === 1, 'the first try');
    for (const tries of [2, 3, 4]) {
      await tick(20);
      expect(t.phone.held).toBeNull();
      await t.sync();
      expect(t.keys()).toHaveLength(tries);
    }
    expect(t.phone.held).not.toBeNull();
    expect(t.state().session.state).toBe('ready');
  });

  it('goes with everything else when somebody signs out, at once', async () => {
    const t = await opened([makeLetter()]);
    const leaving = t.runtime.leave();
    expect(t.phone).toMatchObject({ held: null, record: null, ask: false });
    await leaving;
  });
});

describe('whether the widget may ask', () => {
  it('not while something waits that the server does not know', async () => {
    const [first, second] = [makeLetter(), makeLetter()];
    const t = await opened([first, second]);
    const scope = t.state().scope!;
    for (const change of [
      () => scope.patch((o) => o.setLetterState(first.id, { opened: true })),
      () => scope.patch((o) => o.setLetterState(second.id, { archived: true })),
      () => scope.patch((o) => o.setLetterState(second.id, { deleted: true })),
      () => scope.patch((o) => o.setConnectionPrefs('conn-ben', { muted: true })),
    ]) {
      t.runtime.setOnline(false);
      await change();
      await until(() => !t.phone.ask, 'the closed gate');
      t.runtime.setOnline(true);
      await until(() => t.phone.ask, 'the open gate');
      await tick(20);
    }
    // The gate was never open beside a record that knew more than the server.
    expect(t.phone.log.filter((entry) => entry.startsWith('show')).slice(0, 2)).toEqual(['show note, closed gate', 'show note']);
  });

  it('but still while something waits that changes nothing for the mailbox', async () => {
    const letter = makeLetter();
    const t = await opened([letter]);
    t.runtime.setOnline(false);
    const scope = t.state().scope!;
    await scope.patch((o) => o.setLetterState(letter.id, { favorite: true }));
    await scope.patch((o) => o.setConnectionPrefs('conn-ben', { nickname: 'B' }));
    await scope.patch((o) => o.setPreferences({ haptics: false }));
    await scope.sendLetter({ kind: 'note', connectionId: 'conn-ben', body: 'Hi', style: { stationery: 'meadow', envelope: 'classic', stamp: 'heart', seal: 'flower' } });
    await tick(20);
    expect(t.phone.ask).toBe(true);
    expect(await scope.outbox.changesUnopened()).toBe(false);
  });

  it('a change that the server refused for good holds nothing up', async () => {
    const t = await opened();
    const scope = t.state().scope!;
    t.server.failNext('set_connection_prefs', 'not_found');
    await scope.patch((o) => o.setConnectionPrefs('conn-ben', { muted: true }));
    await t.sync();
    expect((await scope.outbox.list()).map(({ status }) => status)).toEqual(['attention']);
    expect(t.phone.ask).toBe(true);
  });

  it('the app ended before it could close the gate: the next start does', async () => {
    const letter = makeLetter();
    const t = await opened([letter]);
    t.runtime.setOnline(false);
    await t.state().scope!.patch((o) => o.setLetterState(letter.id, { favorite: true, archived: true }));
    await tick(20);
    Object.assign(t.phone, { ask: true });
    const again = t.restart();
    again.setOnline(false);
    await again.start();
    await until(() => !t.phone.ask, 'the closed gate');
  });
});

describe('what the widget heard and what the app knows', () => {
  it('after every completed sync the record is written again, once', async () => {
    const t = await opened([makeLetter()]);
    t.phone.look = 'everything';
    await t.sync();
    expect(t.phone).toMatchObject({ look: null, log: ['show note'] });
    await t.sync();
    expect(t.phone.log).toEqual(['show note', 'show note']);
  });

  it.each(['offline', 'unknown', 'rate_limited'] as const)('a sync that ends with "%s" leaves it alone', async (fault) => {
    const t = await opened([]);
    t.phone.look = 'note';
    for (const step of ['sync_account', 'sync_letters']) {
      t.server.failNext(step, fault);
      await t.sync();
      expect(t.state().sync.error).toBe(fault);
    }
    expect(t.phone).toMatchObject({ look: 'note', log: [] });
  });

  it('opening the app without a connection does not close a mailbox that the widget has opened', async () => {
    const t = await opened([]);
    t.phone.look = 'note';
    t.server.put(ANA, makeLetter());
    t.server.failNext('my_status', 'offline');
    t.server.failNext('sync_account', 'offline');
    const again = t.restart();
    await again.start();
    await until(() => again.store.getState().sync.error === 'offline', 'the sync');
    await tick(30);
    expect(t.phone).toMatchObject({ look: 'note', log: [] });
    // With one it says what it knows then.
    await again.store.getState().scope!.sync({ fresh: true });
    await tick(20);
    expect(t.phone).toMatchObject({ look: null });
    expect(mailIn(t.phone.record)).toBe('note');
  });

  it('another color is shown at once, without a sync', async () => {
    const t = await opened([makeLetter()]);
    await writeSetting(t.state().scope!.db, 'mailboxColor', 'burgundy');
    t.runtime.store.setState((s) => ({ revisions: { ...s.revisions, settings: s.revisions.settings + 1 } }));
    await tick(20);
    expect(t.phone.log).toEqual(['show note']);
    expect(JSON.parse(t.phone.record!)).toMatchObject({ color: 'burgundy' });
  });

  it('a completed sync is not forgotten when something else changes before the drawing', async () => {
    const t = await opened([makeLetter()]);
    t.phone.look = 'everything';
    const { sync } = t.state();
    t.runtime.store.setState({ sync: { ...sync, syncing: true, error: null } });
    t.runtime.store.setState({ sync: { ...sync, error: null } });
    t.runtime.store.setState((s) => ({ revisions: { ...s.revisions, settings: s.revisions.settings + 1 } }));
    await tick(20);
    expect(t.phone).toMatchObject({ look: null, log: ['show note'] });
  });

  it('signing out wins over a drawing at every step of it', async () => {
    for (const step of ['state', 'session', 'outbox'] as const) {
      const t = await opened([makeLetter()]);
      const scope = t.state().scope!;
      let release = () => undefined as void;
      let reached = false;
      const wait = new Promise<void>((resolve) => (release = resolve));
      const slow = <T>(task: () => Promise<T>) => async () => {
        const result = await task();
        reached = true;
        await wait;
        return result;
      };
      if (step === 'state') t.mailbox.looks!.state = slow(t.mailbox.looks!.state);
      else if (step === 'session') t.auth.session = slow(t.auth.session);
      else scope.outbox.changesUnopened = slow(async () => false);
      t.server.put(ANA, makeLetter());
      void scope.sync({ fresh: true });
      await until(() => reached, step);
      const leaving = t.runtime.leave();
      release();
      await leaving;
      await tick(30);
      expect([step, t.phone.record, t.phone.held, t.phone.log.at(-1)]).toEqual([step, null, null, 'clear']);
    }
  });
});

it('Android asks for no key and is told no more than before', async () => {
  const server = new FakeServer();
  server.add(ANA, 'adult', [makeLetter()]);
  const t = makeRuntime(server);
  let asked = 0;
  t.auth.session = async () => String(asked++);
  t.auth.user = user;
  await t.runtime.start();
  await until(() => t.mailbox.mail === 'note', 'the mailbox');
  await tick(30);
  const before = t.mailbox.calls.length;
  await t.state().scope!.sync({ fresh: true });
  await t.runtime.signedIn(user);
  await tick(30);
  expect(t.mailbox.calls).toHaveLength(before);
  // Nor does a completed sync alone make it look into the database.
  const scope = t.state().scope!;
  const unopened = jest.spyOn(scope, 'unopened');
  const { sync } = t.state();
  t.runtime.store.setState({ sync: { ...sync, syncing: true } });
  t.runtime.store.setState({ sync });
  await tick(20);
  expect(unopened).not.toHaveBeenCalled();
  expect([asked, server.count('create_mailbox_key')]).toEqual([0, 0]);
});

describe('the calls that leave the app', () => {
  const load = (native: object | null) => {
    let port!: typeof import('@/data/platform/mailbox').mailbox;
    jest.isolateModules(() => {
      jest.doMock('../../modules/mailbox-widget', () => ({ MailboxWidget: native }));
      port = jest.requireActual<typeof import('@/data/platform/mailbox')>('@/data/platform/mailbox').mailbox;
    });
    return port;
  };

  it('iPhone', async () => {
    const native = { show: jest.fn(), clear: jest.fn(), lookState: async () => ({ onHomeScreen: true, ask: false }), allowLooks: jest.fn() };
    const port = load(native);
    port.show('r', true, false);
    port.looks!.allow('k', 's');
    expect(native.show.mock.calls).toEqual([['r', false]]);
    expect(native.allowLooks.mock.calls).toEqual([['k', 's']]);
    expect(await port.looks!.state()).toEqual({ onHomeScreen: true, ask: false, session: null, key: null, record: null });
  });

  it('Android, whose functions take no value more than they know', () => {
    const native = { show: jest.fn(), clear: jest.fn(), allowChecks: jest.fn() };
    const port = load(native);
    port.show('r', true, true);
    expect(port.looks).toBeUndefined();
    expect([native.allowChecks.mock.calls, native.show.mock.calls]).toEqual([[[true]], [['r']]]);
    expect(load(null).looks).toBeUndefined();
  });
});

it('the id of the sign-in stays when the token is renewed, and is never the token', async () => {
  const token = (claims: object) => `x.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.x`;
  const storage = new MemoryStore();
  const auth = createAuth(createSupabase('https://server.test', 'sb_publishable_ids', storage), storage);
  auth.setActive(false);
  expect(await auth.session()).toBeNull();
  for (const [raw, id] of [
    [JSON.stringify({ access_token: token({ session_id: 'one', exp: 1 }) }), 'one'], [JSON.stringify({ access_token: token({ session_id: 'one', exp: 2 }) }), 'one'],
    [JSON.stringify({ access_token: token({ session_id: 'two' }) }), 'two'], [JSON.stringify({ access_token: token({}) }), null], ['{"access_token":"x"}', null], ['half', null],
  ] as const) {
    storage.values.set('thenote.session', raw);
    expect(await auth.session()).toBe(id);
  }
});
