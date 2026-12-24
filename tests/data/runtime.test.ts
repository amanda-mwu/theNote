import { AppError } from '@/domain/errors';

import { ANA, BEN, FakeServer, STYLE, codeOf, makeLetter, makeRuntime, tick, until } from './helpers';

const ana = { id: ANA, email: 'ana@example.test' };
const ben = { id: BEN, email: 'ben@example.test' };

async function signedIn() {
  const t = makeRuntime();
  t.server.add(ANA, 'adult', [makeLetter({ body: 'secret of Ana' })]);
  t.server.add(BEN);
  await t.runtime.start();
  t.auth.signIn(ana);
  await until(() => t.state().session.state === 'ready', 'ready');
  await t.runtime.scope().sync();
  return t;
}

describe('launch', () => {
  it('without a session is signed out', async () => {
    const t = makeRuntime();
    expect(t.state().session.state).toBe('loading');
    await t.runtime.start();
    expect(t.state().session.state).toBe('signedOut');
  });

  it('opens at once from local data when offline', async () => {
    const t = await signedIn();
    t.server.failNext('my_status', 'offline', 'offline');
    const again = t.restart();
    again.setOnline(false);
    await again.start();
    const state = again.store.getState();
    expect(state.session.state).toBe('ready');
    expect((await again.scope().find({})).items).toHaveLength(1);
  });

  it('without connection or local data stays loading with a reason, then recovers', async () => {
    const t = makeRuntime();
    t.server.add(ANA);
    t.auth.user = ana;
    t.server.failNext('my_status', 'offline');
    await t.runtime.start();
    expect(t.state().session).toMatchObject({ state: 'loading', error: 'offline' });
    await t.runtime.refresh();
    expect(t.state().session).toMatchObject({ state: 'ready', error: null });
  });

  it('does not sign out or delete anything when secure storage fails', async () => {
    const t = await signedIn();
    const get = t.auth.current;
    t.auth.current = async () => {
      throw new Error('keychain locked');
    };
    const again = t.restart();
    await again.start();
    expect(again.store.getState().session).toMatchObject({ state: 'loading', error: 'unknown' });
    expect(t.files.files.size).toBe(1);
    t.auth.current = get;
    await again.refresh();
    expect(again.store.getState().session.state).toBe('ready');
  });

  it.each([['while letters are being deleted', 'vault'], ['while the session is being ended', 'auth']])(
    'finishes a sign-out that was cut off %s', async (_, where) => {
      const t = await signedIn();
      const end = t.auth.signOut;
      const remove = t.files.remove;
      const never = () => new Promise<never>(() => undefined);
      if (where === 'vault') t.files.remove = never;
      else t.auth.signOut = never;
      void t.runtime.leave();
      await tick(20);
      expect(t.auth.user).toEqual(ana); // the app is ended here
      t.auth.signOut = end;
      t.files.remove = remove;
      const asked = t.server.calls.length;
      const again = t.restart();
      await again.start();
      expect(again.store.getState().session).toMatchObject({ state: 'signedOut', userId: null });
      expect([t.auth.user, t.files.files.size, t.server.calls.length]).toEqual([null, 0, asked]);
    });

  it('after reinstalling forgets sessions and keys the system had kept', async () => {
    const t = await signedIn();
    t.first.launch = true;
    const again = t.restart();
    await again.start();
    expect(again.store.getState().session.state).toBe('signedOut');
    expect(t.auth.user).toBeNull();
    expect([...t.keys.values.keys()].filter((k) => k.includes('dbkey'))).toEqual([]);
  });
});

describe('account states', () => {
  it.each([
    ['needs_profile', 'needsProfile'],
    ['child_enrolled', 'childEnrolled'],
    ['consent_required', 'consentRequired'],
    ['suspended', 'suspended'],
  ])('%s', async (server, state) => {
    const t = await signedIn();
    t.server.mailboxes.get(ANA)!.state = server;
    await t.runtime.refresh();
    expect(t.state()).toMatchObject({ session: { state }, scope: null, account: null });
    expect(codeOf(Promise.resolve().then(() => t.runtime.scope()))).resolves.toBe('not_signed_in');
    // Only a suspended account may come back to its data.
    expect(t.files.files.size).toBe(server === 'suspended' ? 1 : 0);
  });

  it('notices a withdrawn consent during a sync, deletes the data and stops the reminder', async () => {
    const t = await signedIn();
    await t.runtime.setReminder({ enabled: true, hour: 20, minute: 0 });
    t.server.mailboxes.get(ANA)!.state = 'consent_required';
    await t.runtime.scope().sync();
    await until(() => t.state().session.state === 'consentRequired');
    await until(() => t.files.files.size === 0);
    expect(t.reminders.scheduled).toBeNull();
    expect([...t.keys.values.keys()].filter((k) => k.includes('dbkey'))).toEqual([]);
  });

  it('shows a suspended account as suspended when it starts offline', async () => {
    const t = await signedIn();
    t.server.mailboxes.get(ANA)!.state = 'suspended';
    await t.runtime.refresh();
    t.server.failNext('my_status', 'offline');
    const again = t.restart();
    await again.start();
    expect(again.store.getState()).toMatchObject({ session: { state: 'suspended' }, scope: null });
  });

  it('asks for new terms', async () => {
    const t = await signedIn();
    expect(t.state().needsTerms).toBe(false);
    t.server.mailboxes.get(ANA)!.account.profile.terms_version = 'old';
    await t.runtime.scope().sync();
    await until(() => t.state().needsTerms);
  });
});

describe('signing out', () => {
  it('deletes file, key and reminder, and stops showing anything at once', async () => {
    const t = await signedIn();
    await t.runtime.setReminder({ enabled: true, hour: 20, minute: 0 });
    const done = t.runtime.leave();
    expect(t.state()).toMatchObject({ session: { state: 'signedOut', email: null }, account: null });
    await done;
    expect(t.state().scope).toBeNull();
    expect(t.files.files.size).toBe(0);
    expect([...t.keys.values.keys()]).toEqual([]);
    expect(t.reminders.scheduled).toBeNull();
    expect(t.auth.user).toBeNull();
  });

  it('does not wait for a slow request', async () => {
    const t = await signedIn();
    const release = t.server.hold('my_status');
    void t.runtime.refresh();
    await tick();
    void t.runtime.leave();
    await until(() => t.auth.user === null && t.files.files.size === 0, 'wipe during a slow request');
    release();
  });

  it('finishes an interrupted wipe at the next launch; the key is gone already', async () => {
    const t = await signedIn();
    t.files.failRemove = true;
    await t.runtime.leave();
    expect(t.files.files.size).toBe(1);
    expect([...t.keys.values.keys()].some((k) => k.includes('dbkey'))).toBe(false);
    t.files.failRemove = false;
    await t.restart().start();
    expect(t.files.files.size).toBe(0);
  });

  it('happens by itself when the session was ended elsewhere', async () => {
    const t = await signedIn();
    t.auth.sessionValid = false;
    await t.runtime.scope().sync();
    await until(() => t.state().session.state === 'signedOut');
    await until(() => t.files.files.size === 0);
  });

  it('does not happen when an expired token can be renewed', async () => {
    const t = await signedIn();
    t.server.failNext('my_status', 'not_signed_in');
    await t.runtime.refresh();
    expect(t.state().session.state).toBe('ready');
    expect(t.files.files.size).toBe(1);
  });
});

describe('switching accounts', () => {
  it('never shows or stores a late reply of the previous account', async () => {
    const t = await signedIn();
    const oldScope = t.runtime.scope();
    t.server.put(ANA, makeLetter({ body: 'late letter for Ana' }));
    t.server.mailboxes.get(ANA)!.account.profile.display_name = 'Late Ana';
    const release = t.server.hold('sync_letters');
    const releaseAccount = t.server.hold('sync_account');
    const exported = codeOf(t.runtime.call((api) => api.syncAccount()));
    void oldScope.sync();
    await tick();
    const seen: string[] = [];
    t.auth.signIn(ben);
    await until(() => t.state().session.userId === BEN);
    t.runtime.store.subscribe((s) => seen.push(JSON.stringify([s.account, s.session])));
    release();
    releaseAccount();
    await until(() => t.state().session.state === 'ready');
    await t.runtime.scope().sync();
    expect(await exported).toBe('not_signed_in');
    expect(t.state().account?.profile.id).toBe(BEN);
    expect((await t.runtime.scope().find({})).items).toEqual([]);
    expect(seen.join()).not.toMatch(/Ana|ana@/);
    expect(t.runtime.scope()).not.toBe(oldScope);
    expect(t.files.files.size).toBe(1); // only Ben's
  });

  it('never sends the previous account’s letters as the next one', async () => {
    const t = await signedIn();
    t.runtime.setOnline(false);
    await t.runtime.scope().sendLetter({ kind: 'note', connectionId: 'conn-ben', body: 'from Ana', style: STYLE });
    const old = t.runtime.scope();
    t.auth.signIn(ben);
    await until(() => t.state().session.userId === BEN);
    t.runtime.setOnline(true);
    await old.resume().catch(() => undefined);
    await until(() => t.state().session.state === 'ready');
    await t.runtime.scope().sync();
    expect(t.server.accepted).toEqual([]);
  });

  it('keeps everything when the same person confirms with a new code', async () => {
    const t = await signedIn();
    const scope = t.runtime.scope();
    t.auth.signIn(ana);
    await tick(20);
    expect(t.state().scope).toBe(scope);
  });
});

describe('daily reminder', () => {
  it('is off and asks nothing until it is switched on', async () => {
    const t = await signedIn();
    expect(await t.runtime.reminder()).toMatchObject({ enabled: false, permission: 'undetermined' });
    expect(t.reminders.asked).toBe(0);
    expect(await t.runtime.setReminder({ enabled: true, hour: 8, minute: 30 })).toBe('saved');
    expect([t.reminders.asked, t.reminders.scheduled]).toEqual([1, '8:30']);
    await t.runtime.setReminder({ enabled: false, hour: 8, minute: 30 });
    expect(t.reminders.scheduled).toBeNull();
  });

  it('stays off when the system says no', async () => {
    const t = await signedIn();
    t.reminders.state = 'denied';
    expect(await t.runtime.setReminder({ enabled: true, hour: 8, minute: 30 })).toBe('denied');
    expect(await t.runtime.reminder()).toMatchObject({ enabled: false });
  });
});

describe('store age signal', () => {
  const start = async (change: (t: ReturnType<typeof makeRuntime>) => void) => {
    const t = makeRuntime();
    t.server.add(ANA);
    t.auth.user = ana;
    change(t);
    await t.runtime.start();
    await tick(20);
    return { ...t, sent: t.server.calls.filter((c) => c.name === 'apply_age_signal').map((c) => c.args) };
  };
  it('reports a real upper bound once', async () => {
    expect((await start((t) => (t.signal.maxAge = 15))).sent).toEqual([{ p_max_age: 15 }]);
  });
  it('does nothing without one, when declined, or where no such rules apply', async () => {
    expect((await start(() => undefined)).sent).toEqual([]);
    expect((await start((t) => (t.signal.shared = false))).sent).toEqual([]);
    const elsewhere = await start((t) => Object.assign(t.signal, { applies: false, maxAge: 15 }));
    expect([elsewhere.sent, elsewhere.signal.reads]).toEqual([[], 0]);
  });
  it('does not repeat the system question at the next launch after a no', async () => {
    const t = await start((x) => (x.signal.shared = false));
    await t.restart().start();
    await tick(20);
    expect(t.signal.reads).toBe(1);
  });
  it('a failure does not keep the account from opening', async () => {
    const t = await start((x) => {
      x.signal.maxAge = 15;
      x.server.failNext('apply_age_signal', 'unknown');
    });
    expect(t.state().session.state).toBe('ready');
  });
});

it('drops an answer that arrives after signing out', async () => {
  const t = await signedIn();
  const release = t.server.hold('export_my_data');
  const exported = t.runtime.call((api) => api.exportMyData());
  await tick();
  const checked = expect(exported).rejects.toEqual(new AppError('not_signed_in'));
  await t.runtime.leave();
  release();
  await checked;
});

it('works with a server that has no such account yet', async () => {
  const t = makeRuntime(new FakeServer());
  t.auth.user = ana;
  await t.runtime.start();
  expect(t.state().session.state).toBe('needsProfile');
});
