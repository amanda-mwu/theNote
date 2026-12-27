/** One person with two phones, and letters that wait on one of them. */
import { ANA, FakeServer, STYLE, makeAccount, makeLetter, makeRuntime, openScope, tick, until } from './helpers';

const note = (body: string) => ({ kind: 'note', connectionId: 'conn-ben', body, style: STYLE }) as const;

let server: FakeServer;
beforeEach(() => {
  server = new FakeServer();
  server.add(ANA);
});
async function phone() {
  const opened = await openScope(server);
  await opened.scope.sync();
  return opened;
}
type Phone = Awaited<ReturnType<typeof phone>>;
const bodies = async (p: Phone) => (await p.scope.find({}, { limit: 100 })).items.map((i) => i.letter.body).sort();
/** Bodies in the order in which the server took them. */
const arrived = () => server.accepted.map((id) => server.mailboxes.get(ANA)!.letters.get(id)!.body);

describe('two phones of one person', () => {
  it('end up with the same letters, whichever sent, deleted or changed them', async () => {
    const [kept, dropped] = [makeLetter({ body: 'kept' }), makeLetter({ body: 'dropped' })];
    server.put(ANA, kept);
    server.put(ANA, dropped);
    const [a, b] = [await phone(), await phone()];
    a.net.online = false;
    b.net.online = false;
    await a.scope.sendLetter(note('from a'));
    await a.scope.patch((o) => o.setLetterState(dropped.id, { favorite: true }));
    await a.scope.patch((o) => o.setLetterState(kept.id, { opened: true, favorite: true }));
    await b.scope.sendLetter(note('from b'));
    await b.scope.patch((o) => o.setLetterState(dropped.id, { deleted: true }));
    await b.scope.patch((o) => o.setLetterState(kept.id, { archived: true }));
    for (const p of [b, a, b]) {
      p.net.online = true;
      await p.scope.resume();
    }
    for (const p of [a, b]) {
      expect(await bodies(p)).toEqual(['from a', 'from b', 'kept']);
      expect(await p.scope.letter(kept.id)).toMatchObject({ favorite: true, archived: true, opened_at: expect.any(String) });
      expect(await p.scope.letter(dropped.id)).toBeNull();
      expect(p.raw.prepare('SELECT count(*) AS n FROM outbox').get()).toEqual({ n: 0 });
    }
    expect(server.accepted).toHaveLength(2);
  });

  it('agree about what is unopened, also after a time without a connection and a restart', async () => {
    const answer = { body: 'yes', stationery: 'meadow', answered_at: '2026-12-02T00:00:00Z' } as const;
    const letters = [makeLetter(), makeLetter({ kind: 'question' }), makeLetter({ kind: 'question', mine: true, answer, archived: true })];
    for (const letter of letters) server.put(ANA, letter);
    const [a, b] = [await phone(), await phone()];
    const [all, none] = [{ notes: true, questions: true, answers: true, several: true }, { notes: false, questions: false, answers: false, several: false }];
    expect([await a.scope.unopened([]), await b.scope.unopened([])]).toEqual([all, all]);

    a.net.online = false;
    for (const letter of letters) await a.scope.patch((o) => o.setLetterState(letter.id, { opened: true }));
    expect(await a.scope.unopened([])).toEqual(none);
    await b.scope.sync();
    expect(await b.scope.unopened([])).toEqual(all); // it can't know yet
    const again = await openScope(server, { raw: a.raw, online: false });
    expect(await again.scope.unopened([])).toEqual(none);

    again.net.online = true;
    await again.scope.resume();
    expect(await again.scope.unopened([])).toEqual(none);
    const calls = server.calls.length;
    await b.scope.sync();
    expect(await b.scope.unopened([])).toEqual(none);
    expect(server.calls.slice(calls).map((c) => c.name)).toEqual(['sync_account', 'sync_letters']); // the usual ones and no other
  });

  it('keep the words of both answers, and only one is the answer', async () => {
    const question = makeLetter({ kind: 'question' });
    server.put(ANA, question);
    const [a, b] = [await phone(), await phone()];
    for (const [p, body] of [[a, 'first'], [b, 'second']] as const) {
      p.net.online = false;
      await p.scope.sendAnswer({ letterId: question.id, body, stationery: 'meadow' });
    }
    for (const p of [a, b]) {
      p.net.online = true;
      await p.scope.resume();
      expect((await p.scope.letter(question.id))?.answer?.body).toBe('first');
    }
    expect(await a.scope.outbox.list()).toEqual([]);
    expect(await b.scope.outbox.list()).toMatchObject([{ status: 'attention', error: 'already_answered', answer: { body: 'second' } }]);
  });

  it('a removal in a page that was interrupted still arrives', async () => {
    server.pageSize = 1;
    const letter = makeLetter({ body: 'gone soon' });
    server.put(ANA, letter);
    const p = await phone();
    server.put(ANA, makeLetter({ body: 'new' }));
    server.drop(ANA, letter.id);
    const release = server.hold('sync_letters');
    const run = p.scope.sync();
    server.failNext('sync_letters', 'offline');
    release();
    await run;
    expect(await bodies(p)).toContain('gone soon');
    await p.scope.resume();
    expect(await bodies(p)).toEqual(['new']);
  });
});

it('an account snapshot that is under way does not undo a change made meanwhile', async () => {
  const p = await phone();
  const before = server.count('sync_account');
  const release = server.hold('sync_account');
  const pull = p.scope.pullAccount(); // as after every change to people
  await until(() => server.count('sync_account') > before);
  // The reply on its way is from before the change; the one after it gets lost and cannot repair anything.
  server.failNext('sync_account', 'offline');
  await p.scope.patch((o) => o.setConnectionPrefs('conn-ben', { nickname: 'Benny' }));
  await tick(30);
  release();
  await pull;
  await tick(30);
  expect((await p.scope.account())?.connections[0]?.nickname).toBe('Benny');
});

describe('letters that wait', () => {
  const offline = async (...texts: string[]) => {
    const p = await phone();
    p.net.online = false;
    for (const text of texts) await p.scope.sendLetter(note(text));
    p.net.online = true;
    return p;
  };

  it('go out in the order in which they were written', async () => {
    const p = await offline('one', 'two', 'three');
    await p.scope.resume();
    expect(arrived()).toEqual(['one', 'two', 'three']);
  });

  it('keep that order when the server has a hiccup on the first', async () => {
    const p = await offline('one', 'two');
    server.failNext('send_letter', 'unknown');
    await p.scope.resume();
    p.clock.now += 3_600_000;
    await p.scope.resume();
    expect(arrived()).toEqual(['one', 'two']);
  });

  it('are not overtaken by a new one', async () => {
    const p = await offline('one');
    server.failNext('send_letter', 'unknown');
    await p.scope.resume();
    await p.scope.sendLetter(note('two'));
    p.clock.now += 3_600_000;
    await p.scope.resume();
    expect(arrived()).toEqual(['one', 'two']);
  });

  it('go out at once when the connection returns, without sitting out the pause', async () => {
    const p = await phone();
    server.failNext('send_letter', 'offline');
    expect(await p.scope.sendLetter(note('one'))).toEqual({ status: 'waiting', itemId: expect.any(String) });
    await p.scope.sync({ fresh: true });
    expect(server.accepted).toEqual([]);
    await p.scope.resume(); // the clock has not moved
    expect(arrived()).toEqual(['one']);
  });

  it('are not sent while they are being taken back', async () => {
    const p = await phone();
    server.failNext('send_letter', 'offline');
    await p.scope.sendLetter(note('one'));
    await p.scope.sync({ fresh: true });
    const [item] = await p.scope.outbox.list();
    p.clock.now += 3_600_000; // due again
    const before = server.count('sync_letters');
    const release = server.hold('sync_letters');
    const taken = p.scope.cancel(item!.id);
    await until(() => server.count('sync_letters') > before);
    const run = p.scope.sync({ fresh: true });
    await tick(20);
    release();
    expect(await taken).toMatchObject({ status: 'draft' });
    await run;
    expect(server.accepted).toEqual([]);
    expect(await p.scope.drafts()).toMatchObject([{ body: 'one' }]);
  });

  it('are not offered as a draft when an earlier try had arrived, even if a later one was refused', async () => {
    const p = await phone();
    server.failNext('send_letter', 'lost reply', 'not_connected');
    server.failNext('sync_letters', 'offline', 'offline', 'offline');
    await p.scope.sendLetter(note('one'));
    await p.scope.sync({ fresh: true });
    await p.scope.resume();
    const [item] = await p.scope.outbox.list();
    expect(item).toMatchObject({ status: 'attention', error: 'not_connected' });
    expect(await p.scope.cancel(item!.id)).toEqual({ status: 'already_sent' });
    expect(await p.scope.drafts()).toEqual([]);
    expect(server.accepted).toHaveLength(1);
  });

  it('can go out after the two people connected again', async () => {
    const p = await offline('one');
    server.failNext('send_letter', 'not_connected');
    await p.scope.resume();
    // Reconnecting always makes a new connection, with a new id (docs/CONTRACT.md).
    const { connections } = makeAccount(ANA);
    server.mailboxes.get(ANA)!.account.connections = [{ ...connections[0]!, id: 'conn-ben-again' }];
    await p.scope.sync({ fresh: true });
    const [item] = await p.scope.outbox.list();
    await p.scope.retry(item!.id);
    expect(server.calls.filter((c) => c.name === 'send_letter').at(-1)?.args.p_connection_id).toBe('conn-ben-again');
  });

  it('do not wait for a date from a clock that was wrong', async () => {
    const p = await offline('one');
    p.clock.now += 365 * 86_400_000;
    server.failNext('send_letter', 'unknown');
    await p.scope.resume();
    p.clock.now -= 365 * 86_400_000 - 3_600_000; // corrected; an hour has passed
    await p.scope.resume();
    expect(arrived()).toEqual(['one']);
  });
});

it('signing out at any moment of opening the account leaves nothing on the screen', async () => {
  const shownAfter: number[] = [];
  let opened = false;
  // Everything here is promises. This lets them all finish, without the 120 × 2 timers that took most of the 5 seconds a test has.
  const settled = () => new Promise<void>((resolve) => setImmediate(resolve));
  // One step further each time, until the account was open before the person left.
  for (let steps = 0; !opened; steps += 1) {
    if (steps > 1_000) throw new Error('the account never opened');
    const t = makeRuntime();
    t.server.add(ANA, 'adult', [makeLetter()]);
    await t.runtime.start();
    t.auth.signIn({ id: ANA, email: 'ana@example.test' });
    while (t.state().session.state !== 'ready') await settled();
    await t.runtime.scope().sync();
    const again = t.restart();
    const opening = again.start().catch(() => undefined);
    for (let i = 0; i < steps; i += 1) await Promise.resolve();
    opened = again.store.getState().session.state === 'ready';
    const leaving = again.leave();
    await Promise.all([opening, leaving]);
    await settled();
    const { session, scope, account } = again.store.getState();
    if (session.state !== 'signedOut' || scope || account) shownAfter.push(steps);
  }
  expect(shownAfter).toEqual([]);
});
