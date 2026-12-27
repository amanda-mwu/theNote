import { createSupabase } from '@/data/client';
import { writeSetting } from '@/data/settings';
import { MAILBOX_COLORS } from '@/domain/catalog';
import { mailboxGo, mailboxLabel, mailboxRecord, mailOf, type Mail, type Unopened } from '@/domain/mailbox';
import type { Letter } from '@/domain/types';
import { actions } from '@/state/actions';
import { setAppForTests } from '@/state/app';

import { ANA, BEN, CAM, FakeServer, makeLetter, makeRuntime, tick, until, uuid } from './helpers';

const user = { id: ANA, email: 'ana@example.com' };
const ben = { id: BEN, email: 'ben@example.com' };
const ANSWER = { body: 'Yes', stationery: 'meadow', answered_at: '2026-12-02T10:00:00Z' } as Letter['answer'];
const note = (patch: Partial<Letter> = {}) => makeLetter(patch);
const question = (patch: Partial<Letter> = {}) => makeLetter({ kind: 'question', ...patch });
const answer = (patch: Partial<Letter> = {}) => makeLetter({ kind: 'question', mine: true, answer: ANSWER, ...patch });

/** The app with these letters, opened and synced. */
async function opened(letters: Letter[], band?: 'adult' | 'teen' | 'child') {
  const server = new FakeServer();
  server.add(ANA, band, letters);
  server.add(BEN);
  const t = makeRuntime(server);
  t.auth.user = user;
  await t.runtime.start();
  await until(() => t.state().sync.lastSyncedAt !== null, 'the first sync');
  await tick(20);
  return t;
}
/** The dots, asked the way the app asks. */
const dots = async (t: Awaited<ReturnType<typeof opened>>, hushed: string[] = []) => t.state().scope!.unopened(hushed);

describe('what the mailbox shows', () => {
  const cases: [Mail, Letter[]][] = [
    ['empty', []],
    ['note', [note()]],
    ['notes', [note(), note()]],
    ['notes', Array.from({ length: 40 }, () => note())],
    ['question', [question()]],
    ['questions', [question(), question(), question()]],
    ['answer', [answer()]],
    ['answers', [answer(), answer()]],
    ['note_question', [note(), question()]],
    ['note_answer', [note(), note(), answer()]],
    ['question_answer', [question(), answer()]],
    ['everything', [note(), question(), answer()]],
    // Opened, sent, or asked without an answer: nothing to discover.
    ['empty', [note({ opened_at: '2026-12-02T10:00:00Z' }), question({ opened_at: '2026-12-02T10:00:00Z' }), note({ mine: true }), question({ mine: true }), answer({ opened_at: '2026-12-02T10:00:00Z' })]],
    // Put away unopened: not pointed out, except an answer.
    ['empty', [note({ archived: true }), question({ archived: true })]],
    ['answer', [answer({ archived: true })]],
  ];
  it.each(cases)('%s', async (mail, letters) => {
    const t = await opened(letters);
    expect(t.mailbox.mail).toBe(mail);
    const { notes, questions, answers } = await dots(t);
    // The dots and the mailbox are one answer.
    expect(mail === 'empty').toBe(!notes && !questions && !answers);
    expect(/note|everything/.test(mail)).toBe(notes);
    expect(/question|everything/.test(mail)).toBe(questions);
    expect(/answer|everything/.test(mail)).toBe(answers);
  });

  it('nothing from people who are quiet or blocked', async () => {
    const t = await opened([note(), question({ other_id: CAM })]);
    expect(t.mailbox.mail).toBe('note_question');
    const box = t.server.mailboxes.get(ANA)!;
    box.account.connections[0]!.muted = true;
    await t.state().scope!.sync({ fresh: true });
    await until(() => t.mailbox.mail === 'question', 'Ben to be quiet');
    box.account.blocked = [{ user_id: CAM } as never];
    await t.state().scope!.sync({ fresh: true });
    await until(() => t.mailbox.mail === 'empty', 'Cam to be blocked');
  });

  it('follows opening, putting away and new letters, and is told only what changed', async () => {
    const first = note();
    const t = await opened([first]);
    const { scope } = t.state();
    await scope!.patch((outbox) => outbox.setLetterState(first.id, { opened: true }));
    await until(() => t.mailbox.mail === 'empty', 'the last one to be opened');
    const asked = question();
    t.server.put(ANA, asked);
    await scope!.sync({ fresh: true });
    await until(() => t.mailbox.mail === 'question', 'the new question');
    await scope!.patch((outbox) => outbox.setLetterState(asked.id, { archived: true }));
    await until(() => t.mailbox.mail === 'empty', 'it to be put away');
    const before = t.mailbox.calls.length;
    await scope!.sync({ fresh: true });
    await tick(20);
    expect(t.mailbox.calls).toHaveLength(before);
  });

  it('asks the database once for a crowd of changes', async () => {
    const t = await opened([]);
    const scope = t.state().scope!;
    const ask = scope.unopened.bind(scope);
    let asked = 0;
    scope.unopened = (hushed) => {
      asked++;
      return ask(hushed);
    };
    t.server.put(ANA, note());
    for (let i = 0; i < 100; i++) scope.changed('letters');
    await scope.sync({ fresh: true });
    await until(() => t.mailbox.mail === 'note', 'the note');
    await tick(20);
    expect(asked).toBeLessThan(8);
  });

  it('has the chosen color and the theme of the app', async () => {
    const t = await opened([]);
    const shown = () => JSON.parse(t.mailbox.record!) as { color: string; look: string };
    expect(shown()).toMatchObject({ color: 'forest', look: 'system' });
    const scope = t.state().scope!;
    await writeSetting(scope.db, 'mailboxColor', 'burgundy');
    scope.changed('settings');
    await until(() => shown().color === 'burgundy', 'the color');
    await scope.patch((outbox) => outbox.setPreferences({ theme: 'dark' }));
    await until(() => shown().look === 'dark', 'the theme');
    // A color this version does not know.
    await writeSetting(scope.db, 'mailboxColor', 'pink' as never);
    scope.changed('settings');
    await until(() => shown().color === 'forest', 'the usual color');
  });
});

it('the record holds nothing but the agreed words', async () => {
  const flags = [true, false];
  const all: Unopened[] = flags.flatMap((notes) => flags.flatMap((questions) => flags.flatMap((answers) => flags.map((several) => ({ notes, questions, answers, several })))));
  const seen = new Set<string>();
  for (const unopened of all) {
    for (const { id } of MAILBOX_COLORS) {
      const record = JSON.parse(mailboxRecord(unopened, id, 'system')) as Record<string, unknown>;
      expect(Object.keys(record)).toEqual(['v', 'mail', 'color', 'look', 'line', 'label']);
      const { v, line, label, mail } = record as { v: number; line: string; label: string; mail: Mail };
      expect(v).toBe(1);
      expect(['A little space for you.', 'Something’s waiting for you.']).toContain(line);
      expect(label).toBe(mailboxLabel(mail));
      // What Android accepts (MailboxRecord.kt).
      expect(label).toMatch(/^Mailbox, (nothing )?unopened [a-z, ]{0,40}inside$/);
      seen.add(mail);
    }
  }
  expect(seen.size).toBe(11);
  const t = await opened([note({ body: 'Secret words' })]);
  for (const word of ['Secret', 'Ben', BEN, ANA, '2026', 'example']) expect(t.mailbox.record).not.toContain(word);
});

it('a tap leads to the page where the unopened one is', () => {
  const at = (notes: boolean, questions: boolean, answers: boolean) => mailboxGo({ notes, questions, answers, several: false });
  expect(at(false, false, false)).toBe('notes');
  expect(at(true, false, false)).toBe('notes');
  expect(at(false, true, false)).toBe('toAnswer');
  expect(at(false, false, true)).toBe('answered');
  expect(at(false, true, true)).toBe('toAnswer');
  expect(at(true, true, true)).toBe('notes');
  expect(mailOf({ notes: false, questions: false, answers: false, several: true })).toBe('empty');
});

it('nor does a tap lead to a letter from somebody who is quiet', async () => {
  const t = await opened([note(), answer({ other_id: CAM })]);
  setAppForTests(t.runtime);
  expect(await actions.mailboxGo()).toBe('notes');
  t.server.mailboxes.get(ANA)!.account.connections[0]!.muted = true;
  await t.state().scope!.sync({ fresh: true });
  await until(() => t.mailbox.mail === 'answer', 'Ben to be quiet');
  expect(await actions.mailboxGo()).toBe('answered');
  setAppForTests(null);
});

describe('nothing of an account stays', () => {
  it('signing out clears it before anything slow happens', async () => {
    const t = await opened([note()]);
    const order: string[] = [];
    const clear = t.mailbox.clear;
    t.mailbox.clear = () => {
      order.push('clear');
      clear();
    };
    t.auth.signOut = async () => {
      order.push('sign out');
      t.auth.user = null;
    };
    const leaving = t.runtime.leave();
    expect(t.mailbox.record).toBeNull(); // At once, before the first wait.
    await leaving;
    expect(order[0]).toBe('clear');
    expect(order).toContain('sign out');
    await tick(20);
    expect(t.mailbox.record).toBeNull();
  });

  it('a look that was on its way when somebody signed out is dropped', async () => {
    const t = await opened([]);
    const scope = t.state().scope!;
    let answer: (value: Unopened) => void = () => undefined;
    const asked = new Promise<void>((resolve) => {
      scope.unopened = () => {
        resolve();
        return new Promise((done) => (answer = done));
      };
    });
    scope.changed('letters');
    await asked;
    await t.runtime.leave();
    answer({ notes: true, questions: false, answers: false, several: false });
    await tick(20);
    expect(t.mailbox.record).toBeNull();
  });

  it('so is one whose last question comes back after that', async () => {
    const t = await opened([note()]);
    const { scope } = t.state();
    const { first } = scope!.db;
    let answer = () => undefined as void;
    const held = new Promise<void>((resolve) => (answer = resolve));
    let asked = false;
    scope!.db.first = (async (text: string, params?: never) => {
      const row = await first.call(scope!.db, text, params);
      if (JSON.stringify([text, params]).includes('mailboxColor')) {
        asked = true;
        await held;
      }
      return row;
    }) as never;
    scope!.changed('letters');
    await until(() => asked, 'the last question');
    const leaving = t.runtime.leave();
    expect(t.mailbox.record).toBeNull();
    answer();
    await leaving;
    await tick(30);
    expect(t.mailbox.record).toBeNull();
  });

  it('the next person sees their own', async () => {
    const t = await opened([note()]);
    t.auth.signIn(ben);
    await until(() => t.state().session.userId === BEN && t.state().session.state === 'ready', 'Ben');
    await until(() => t.mailbox.mail === 'empty', 'the mailbox of Ben');
    const from = t.mailbox.calls.lastIndexOf('note');
    expect(t.mailbox.calls[from + 1]).toBe('clear');
  });

  it.each(['suspended', 'consent_required', 'needs_profile'])('%s', async (state) => {
    const t = await opened([note()]);
    t.server.mailboxes.get(ANA)!.state = state;
    await t.runtime.refresh();
    await tick(20);
    expect(t.mailbox.record).toBeNull();
  });

  it('a start that finds nobody signed in clears what an earlier one left', async () => {
    const t = makeRuntime();
    t.mailbox.record = '{"mail":"note"}';
    await t.runtime.start();
    expect(t.mailbox.record).toBeNull();
  });

  it('so does one that finds somebody without letters on this phone', async () => {
    const t = makeRuntime();
    t.server.add(ANA);
    t.server.failNext('my_status', 'offline');
    t.auth.user = user;
    t.mailbox.record = '{"mail":"note"}';
    await t.runtime.start();
    expect(t.state().session.state).toBe('loading');
    expect(t.mailbox.record).toBeNull();
  });

  it('while the app opens again for the same person it stays', async () => {
    const t = await opened([note()]);
    const again = t.restart();
    const calls = t.mailbox.calls.length;
    await again.start();
    await until(() => again.store.getState().session.state === 'ready', 'the app');
    await tick(20);
    expect(t.mailbox.mail).toBe('note');
    expect(t.mailbox.calls.slice(calls)).not.toContain('clear');
  });

  it('a home screen that fails keeps nobody from the app or from signing out', async () => {
    const t = makeRuntime();
    t.server.add(ANA, 'adult', [note()]);
    t.mailbox.fails = true;
    t.auth.user = user;
    await t.runtime.start();
    expect(t.state().session.state).toBe('ready');
    await tick(20);
    // It is tried again with the next change.
    t.mailbox.fails = false;
    t.state().scope!.changed('letters');
    await until(() => t.mailbox.mail === 'note', 'the next try');
    t.mailbox.fails = true;
    await t.runtime.leave();
    expect(t.state().session.state).toBe('signedOut');
  });

  it('a home screen that took the record but failed afterwards is told again, also when all is as before', async () => {
    const t = await opened([]);
    const show = t.mailbox.show;
    t.mailbox.show = (...args) => {
      show(...args);
      throw new Error('stored, not drawn');
    };
    const letter = note();
    t.server.put(ANA, letter);
    await t.state().scope!.sync({ fresh: true });
    await until(() => t.mailbox.mail === 'note', 'the record');
    t.mailbox.show = show;
    t.server.put(ANA, { ...letter, opened_at: '2026-12-02T10:00:00Z' });
    await t.state().scope!.sync({ fresh: true });
    await until(() => t.mailbox.mail === 'empty', 'the closed mailbox');
  });
});

describe('looking for new letters while the app is closed', () => {
  it('whoever opens the app after a look gets what came since', async () => {
    const t = await opened([]);
    const closed = t.restart();
    await closed.checkMail();
    t.server.put(ANA, note());
    await closed.start();
    await until(() => t.mailbox.mail === 'note', 'the new letter');
  });

  it('a look after one that could not read the account still knows that nobody is there', async () => {
    const t = await opened([note()]);
    const closed = t.restart();
    t.signal.applies = true;
    const [reads, current] = [t.signal.reads, t.auth.current];
    t.auth.current = async () => Promise.reject(new Error('secure storage'));
    await closed.checkMail();
    t.auth.current = current;
    const active: boolean[] = [];
    t.auth.setActive = ((on: boolean) => void active.push(on)) as never;
    await closed.checkMail();
    await tick(20);
    expect(closed.store.getState().session.state).toBe('ready');
    expect(t.signal.reads).toBe(reads);
    expect(active).toEqual([false]);
  });

  it('ends only when the mailbox is drawn and the server has said what it thinks of the account', async () => {
    const t = await opened([]);
    t.server.put(ANA, question());
    const closed = t.restart();
    let slowed = false;
    closed.store.subscribe(({ scope }) => {
      if (!scope || slowed) return;
      slowed = true;
      const unopened = scope.unopened.bind(scope);
      scope.unopened = async (hushed) => {
        await tick(60);
        return unopened(hushed);
      };
    });
    const answer = t.server.hold('my_status');
    let done = false;
    const checking = closed.checkMail().then(() => (done = true));
    await tick(300);
    expect(slowed).toBe(true);
    expect(done).toBe(false);
    answer();
    await checking;
    expect(t.mailbox.mail).toBe('question');

    t.server.put(ANA, note());
    await closed.checkMail();
    expect(t.mailbox.mail).toBe('note_question');
  });

  it('what a closed screen last heard about the connection does not count', async () => {
    const t = await opened([]);
    t.runtime.setOnline(false);
    t.runtime.stop();
    t.server.put(ANA, note());
    await t.runtime.checkMail();
    expect(t.mailbox.mail).toBe('note');
  });

  it('shows what came, with one sync, and no question about the age', async () => {
    const t = await opened([]);
    t.server.put(ANA, question());
    const closed = t.restart();
    t.signal.applies = true;
    const [reads, syncs] = [t.signal.reads, t.server.count('sync_letters')];
    const active: boolean[] = [];
    t.auth.setActive = ((on: boolean) => void active.push(on)) as never;
    await closed.checkMail();
    expect(t.mailbox.mail).toBe('question');
    expect(t.server.count('sync_letters')).toBe(syncs + 1);
    expect(t.signal.reads).toBe(reads);
    expect(active.at(-1)).toBe(false);
    // Whoever opens the app then is asked as usual, and the session is kept fresh.
    await closed.start();
    await until(() => t.signal.reads === reads + 1, 'the question about the age');
    active.length = 0;
    await closed.checkMail();
    expect(active).not.toContain(false);
  });

  it('does not stop keeping the session fresh for somebody who is using the app', async () => {
    const t = await opened([]);
    const active: boolean[] = [];
    t.auth.setActive = ((on: boolean) => void active.push(on)) as never;
    await t.runtime.checkMail();
    expect(active).not.toContain(false);
    t.runtime.setActive(false);
    active.length = 0;
    await t.runtime.checkMail();
    expect(active).toEqual([false]);
  });

  it('two at once are one', async () => {
    const t = await opened([]);
    const closed = t.restart();
    const before = t.server.count('sync_letters');
    await Promise.all([closed.checkMail(), closed.checkMail()]);
    expect(t.server.count('sync_letters')).toBe(before + 1);
  });

  it('without a connection, or with a server that does not answer, nothing changes and nobody is signed out', async () => {
    const t = await opened([note()]);
    t.server.put(ANA, question());
    for (const fault of ['offline', 'unknown', 'rate_limited'] as const) {
      const closed = t.restart();
      t.server.failNext('my_status', fault);
      t.server.failNext('sync_account', fault);
      await closed.checkMail();
      expect(closed.store.getState().session.state).toBe('ready');
      expect(t.mailbox.mail).toBe('note');
    }
  });

  it('a session that was ended elsewhere clears it', async () => {
    const t = await opened([note()]);
    const closed = t.restart();
    t.auth.sessionValid = false;
    await closed.checkMail();
    expect(closed.store.getState().session.state).toBe('signedOut');
    expect(t.mailbox.record).toBeNull();
  });

  it('somebody who signs out meanwhile leaves nothing', async () => {
    const t = await opened([note()]);
    const closed = t.restart();
    const open = t.server.hold('sync_letters');
    const checking = closed.checkMail();
    await until(() => closed.store.getState().session.state === 'ready', 'the account');
    const leaving = closed.leave();
    open();
    await Promise.all([checking, leaving]);
    await tick(20);
    expect(t.mailbox.record).toBeNull();
  });

  it.each([['adult', true], ['teen', true], ['child', false]] as const)('%s: %s', async (band, may) => {
    const t = await opened([note()], band);
    expect(t.mailbox.mail).toBe('note');
    expect(t.mailbox.mayCheck).toBe(may);
  });

  it.each(['child', undefined])('ends when the age becomes %s, also if the picture stays the same', async (band) => {
    const t = await opened([note()], 'teen');
    expect(t.mailbox.mayCheck).toBe(true);
    Object.assign(t.server.mailboxes.get(ANA)!.account.profile, { age_band: band });
    await t.state().scope!.sync({ fresh: true });
    await until(() => !t.mailbox.mayCheck, 'the end of the checks');
    expect(t.mailbox.mail).toBe('note');
  });
});

describe('a renewal that is refused', () => {
  const session = {
    access_token: `x.${Buffer.from(JSON.stringify({ exp: 1, sub: ANA })).toString('base64url')}.x`, refresh_token: 'r', token_type: 'bearer',
    expires_in: 3600, expires_at: 1, user: { id: ANA, email: user.email },
  };
  const real = globalThis.fetch;
  afterEach(() => void (globalThis.fetch = real));
  const left = async (status: number, body: string) => {
    const kept = new Map([['thenote.session', JSON.stringify(session)]]);
    globalThis.fetch = (async () => new Response(body, { status })) as never;
    const client = createSupabase('https://example.com', `key-${uuid()}`, {
      get: async (key) => kept.get(key) ?? null, set: async (key, value) => void kept.set(key, value), remove: async (key) => void kept.delete(key),
    });
    let ended = false;
    client.auth.onAuthStateChange((event) => void (ended ||= event === 'SIGNED_OUT'));
    // It tries again for a while; what counts is that the session is still there in the meantime.
    await Promise.race([client.auth.getSession(), tick(700)]);
    client.auth.stopAutoRefresh();
    return kept.has('thenote.session') && !ended;
  };
  const HTML = '<html>Nothing here</html>';
  it.each([
    [429, '{"code":"over_request_rate_limit"}'], [401, '{"message":"No API key found in request"}'], [403, HTML], [404, HTML], [404, '{"code":"PGRST125"}'],
    [408, ''], [409, '{"code":"conflict"}'], [421, ''], [500, HTML], [503, ''], [200, HTML],
  ])('%s %s says nothing about the session', async (status, body) => {
    expect(await left(status, body)).toBe(true);
  });
  // As the server of this project words it, the new form and the old one.
  it.each([
    [400, '{"code":"refresh_token_not_found","message":"Invalid Refresh Token: Refresh Token Not Found"}'], [400, '{"code":400,"error_code":"refresh_token_not_found","msg":"x"}'],
    [400, '{"code":"refresh_token_already_used"}'], [403, '{"code":"session_not_found"}'], [403, '{"code":"user_banned"}'], [400, '{"error":"invalid_grant","error_description":"x"}'],
  ])('%s %s ends it', async (status, body) => {
    expect(await left(status, body)).toBe(false);
  });
});
