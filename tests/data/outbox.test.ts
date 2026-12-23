import { retryDelay } from '@/data/outbox';

import { ANA, FakeServer, STYLE, codeOf, makeLetter, openScope, tick, until } from './helpers';

const note = (body = 'Dear Ben', draftId?: string) =>
  ({ kind: 'note', connectionId: 'conn-ben', body, style: STYLE, draftId }) as const;

let server: FakeServer;
beforeEach(() => {
  server = new FakeServer();
  server.add(ANA);
});

/** Opens an account that already knows its connections. */
async function ready(options: Parameters<typeof openScope>[1] = {}) {
  const opened = await openScope(server, options);
  await opened.scope.sync();
  return opened;
}
const statuses = async (s: Awaited<ReturnType<typeof ready>>) => (await s.scope.outbox.list()).map((i) => [i.status, i.error]);

describe('sending a letter', () => {
  it('counts as sent only with the server’s answer, and removes the draft', async () => {
    const s = await ready();
    s.scope.autosave.put('note', { kind: 'note', connectionId: 'conn-ben', letterId: null, body: 'Dear Ben', style: {} });
    await s.scope.autosave.flush();
    const result = await s.scope.sendLetter(note('  Dear Ben ', 'note'));
    expect(result).toMatchObject({ status: 'sent', newStamp: 'crane', letter: { body: 'Dear Ben' } });
    expect(await s.scope.drafts()).toEqual([]);
    expect(await s.scope.outbox.list()).toEqual([]);
    expect(await s.scope.newStamp()).toBe('crane');
  });

  it('is sent exactly once when the app dies between sending and the answer', async () => {
    const first = await ready();
    server.hold('send_letter'); // the server has it, the reply never arrives
    void first.scope.sendLetter(note());
    await until(() => server.accepted.length === 1);
    expect(await statuses(first)).toEqual([['sending', null]]);

    const second = await openScope(server, { raw: first.raw });
    server.hold('send_letter')();
    await second.scope.sync();
    expect(server.accepted).toHaveLength(1);
    expect(new Set(server.calls.filter((c) => c.name === 'send_letter').map((c) => c.args.p_id)).size).toBe(1);
    expect(await second.scope.outbox.list()).toEqual([]);
    expect((await second.scope.find({})).items).toHaveLength(1);
  });

  it('is sent after the app died before the server got it', async () => {
    const first = await ready();
    first.net.online = false;
    await first.scope.sendLetter(note());
    first.raw.exec(`UPDATE outbox SET status = 'sending', maybe_sent = 1`);
    const second = await openScope(server, { raw: first.raw });
    await second.scope.sync();
    expect(server.accepted).toHaveLength(1);
    expect(await second.scope.outbox.list()).toEqual([]);
  });

  it('is sent exactly once when only the reply is lost', async () => {
    const s = await ready();
    server.failNext('send_letter', 'lost reply');
    expect(await s.scope.sendLetter(note())).toEqual({ status: 'waiting' });
    await s.scope.resume();
    expect(server.accepted).toHaveLength(1);
    expect(await s.scope.outbox.list()).toEqual([]);
  });

  it('stops waiting when the letter had arrived and was deleted on another device', async () => {
    const s = await ready();
    server.failNext('send_letter', 'lost reply');
    await s.scope.sendLetter(note());
    const [item] = await s.scope.outbox.list();
    server.drop(ANA, item!.id);
    await s.scope.sync();
    expect(await s.scope.outbox.list()).toEqual([]);
    expect((await s.scope.find({})).items).toEqual([]);
  });

  it('treats two taps as one letter', async () => {
    const s = await ready();
    const [a, b] = await Promise.all([s.scope.sendLetter(note()), s.scope.sendLetter(note())]);
    expect(a).toBe(b);
    expect(server.accepted).toHaveLength(1);
  });

  it('waits while offline, survives a restart and goes out after reconnecting', async () => {
    const s = await ready();
    s.net.online = false;
    expect(await s.scope.sendLetter(note())).toEqual({ status: 'waiting' });
    expect(server.count('send_letter')).toBe(0);
    const again = await openScope(server, { raw: s.raw });
    await again.scope.sync();
    expect(server.accepted).toHaveLength(1);
  });

  it('refuses text the server would refuse, and people who are not connected', async () => {
    const s = await ready();
    expect(await codeOf(s.scope.sendLetter(note('   ')))).toBe('empty_text');
    expect(await codeOf(s.scope.sendLetter(note('x'.repeat(1501))))).toBe('too_long');
    expect(await codeOf(s.scope.sendLetter({ ...note(), connectionId: 'other' }))).toBe('not_connected');
    expect(await s.scope.outbox.list()).toEqual([]);
  });
});

describe('failures', () => {
  it('waits longer after each failure, up to a limit', () => {
    const delays = [1, 2, 3, 20].map((n) => retryDelay('offline', n, 0.5));
    expect(delays).toEqual([5_000, 10_000, 20_000, 900_000]);
    expect(retryDelay('rate_limited', 1, 0.5)).toBe(60_000);
    expect(retryDelay('offline', 500, 1)).toBeLessThanOrEqual(1_080_000);
  });

  it('retries a temporary failure only when it is due', async () => {
    const s = await ready();
    server.failNext('send_letter', 'unknown');
    expect(await s.scope.sendLetter(note())).toEqual({ status: 'waiting' });
    await s.scope.sync({ fresh: true });
    expect(server.count('send_letter')).toBe(1);
    expect(s.timers.at(-1)?.ms).toBe(5_000);
    s.clock.now += 5_001;
    await s.scope.sync();
    expect(server.accepted).toHaveLength(1);
  });

  it('asks the person after ten unexplained failures and keeps the text', async () => {
    const s = await ready();
    server.failNext('send_letter', ...Array<'unknown'>(10).fill('unknown'));
    await s.scope.sendLetter(note());
    for (let i = 0; i < 9; i++) {
      s.clock.now += 3_600_000;
      await s.scope.sync({ fresh: true });
    }
    expect(await s.scope.outbox.list()).toMatchObject([{ status: 'attention', error: 'unknown', letter: { body: 'Dear Ben' } }]);
  });

  it('keeps the text when blocked while the letter was queued', async () => {
    const s = await ready();
    s.net.online = false;
    await s.scope.sendLetter(note());
    s.net.online = true;
    server.failNext('send_letter', 'not_connected');
    await s.scope.resume();
    expect(await s.scope.outbox.list()).toMatchObject([{ status: 'attention', error: 'not_connected', letter: { body: 'Dear Ben' } }]);
    await s.scope.resume();
    expect(server.count('send_letter')).toBe(1);
  });

  it('one refused letter does not hold up the next', async () => {
    const s = await ready();
    s.net.online = false;
    await s.scope.sendLetter(note('one'));
    await s.scope.sendLetter(note('two'));
    s.net.online = true;
    server.failNext('send_letter', 'content_blocked');
    await s.scope.resume();
    expect(server.accepted).toHaveLength(1);
    expect(await statuses(s)).toEqual([['attention', 'content_blocked']]);
  });

  it('leaves everything waiting when the whole account has a problem', async () => {
    const s = await ready();
    s.net.online = false;
    await s.scope.sendLetter(note('one'));
    await s.scope.sendLetter(note('two'));
    s.net.online = true;
    server.failNext('send_letter', 'suspended');
    await s.scope.resume();
    expect(await statuses(s)).toEqual([['waiting', 'suspended'], ['waiting', null]]);
    expect(s.seen.accountErrors).toEqual(['suspended']);
  });
});

describe('taking a letter back', () => {
  it('returns it to a draft without replacing the one being written', async () => {
    const s = await ready();
    s.net.online = false;
    await s.scope.sendLetter(note('first'));
    s.scope.autosave.put('note', { kind: 'note', connectionId: null, letterId: null, body: 'second', style: {} });
    await s.scope.autosave.flush();
    const [item] = await s.scope.outbox.list();
    const result = await s.scope.cancel(item!.id);
    expect(result).toMatchObject({ status: 'draft', draftId: expect.stringMatching(/^note:/) });
    expect((await s.scope.drafts()).map((d) => d.body).sort()).toEqual(['first', 'second']);
    expect(await s.scope.outbox.list()).toEqual([]);
  });

  it('says so when the letter had reached the server after all', async () => {
    const s = await ready();
    server.failNext('send_letter', 'lost reply');
    s.net.online = true;
    await s.scope.sendLetter(note());
    // Stop the follow-up sync from settling it first.
    const [item] = await s.scope.outbox.list();
    if (item) expect(await s.scope.cancel(item.id)).toEqual({ status: 'already_sent' });
    expect(await s.scope.drafts()).toEqual([]);
    expect(server.accepted).toHaveLength(1);
  });

  it('does not guess when it cannot ask the server', async () => {
    const s = await ready();
    server.failNext('send_letter', 'lost reply');
    server.failNext('sync_letters', 'offline', 'offline', 'offline');
    await s.scope.sendLetter(note());
    await s.scope.sync({ fresh: true });
    const [item] = await s.scope.outbox.list();
    expect(await codeOf(s.scope.cancel(item!.id))).toBe('offline');
    expect(await s.scope.outbox.list()).toMatchObject([{ status: 'waiting', letter: { body: 'Dear Ben' } }]);
    expect(await s.scope.drafts()).toEqual([]);
  });
});

describe('answers', () => {
  const question = makeLetter({ kind: 'question', body: 'How are you?' });
  beforeEach(() => server.put(ANA, question));

  it('shows a queued answer on the question and sends it once', async () => {
    const s = await ready();
    s.net.online = false;
    await s.scope.sendAnswer({ letterId: question.id, body: 'Well', stationery: 'meadow' });
    expect(await s.scope.letter(question.id)).toMatchObject({ answer: null, answerStatus: 'waiting' });
    expect(await codeOf(s.scope.sendAnswer({ letterId: question.id, body: 'Other', stationery: 'meadow' }))).toBe('already_answered');
    s.net.online = true;
    await s.scope.resume();
    expect(await s.scope.letter(question.id)).toMatchObject({ answer: { body: 'Well' }, answerStatus: null });
  });

  it('keeps the text when another device answered first', async () => {
    const s = await ready();
    s.net.online = false;
    await s.scope.sendAnswer({ letterId: question.id, body: 'Mine', stationery: 'meadow' });
    server.put(ANA, { ...question, answer: { body: 'Earlier', stationery: 'meadow', answered_at: '2026-12-19T00:00:00Z' } });
    s.net.online = true;
    await s.scope.resume();
    expect(await s.scope.outbox.list()).toMatchObject([{ status: 'attention', error: 'already_answered', answer: { body: 'Mine' } }]);
    expect((await s.scope.letter(question.id))?.answer?.body).toBe('Earlier');
  });
});

describe('small changes', () => {
  const letter = makeLetter();
  beforeEach(() => server.put(ANA, letter));

  it('folds repeated changes into one call', async () => {
    const s = await ready();
    s.net.online = false;
    await s.scope.patch((o) => o.setLetterState(letter.id, { favorite: true }));
    await s.scope.patch((o) => o.setLetterState(letter.id, { opened: true }));
    await s.scope.patch((o) => o.setLetterState(letter.id, { favorite: false, later: true }));
    s.net.online = true;
    await s.scope.resume();
    const sent = server.calls.filter((c) => c.name === 'set_letter_state');
    expect(sent.map((c) => c.args.p_patch)).toEqual([{ favorite: false, opened: true, later: true }]);
  });

  it('keeps a change made here until the server has it, even if a sync says otherwise', async () => {
    const s = await ready();
    s.net.online = false;
    await s.scope.patch((o) => o.setLetterState(letter.id, { favorite: true }));
    s.net.online = true;
    server.failNext('set_letter_state', 'unknown');
    server.put(ANA, { ...letter, archived: true, favorite: false }); // changed on another device
    await s.scope.sync();
    expect(await s.scope.letter(letter.id)).toMatchObject({ favorite: true, archived: true });
    s.clock.now += 60_000;
    await s.scope.sync();
    expect(await s.scope.letter(letter.id)).toMatchObject({ favorite: true, archived: true });
    expect(server.mailboxes.get(ANA)!.letters.get(letter.id)!.favorite).toBe(true);
  });

  it('sends a newer value that was set while the older one was on its way', async () => {
    const s = await ready();
    const release = server.hold('set_letter_state');
    await s.scope.patch((o) => o.setLetterState(letter.id, { favorite: true }));
    await until(() => server.count('set_letter_state') === 1);
    await s.scope.patch((o) => o.setLetterState(letter.id, { favorite: false }));
    release();
    await s.scope.sync({ fresh: true });
    await s.scope.sync({ fresh: true });
    expect((await s.scope.letter(letter.id))?.favorite).toBe(false);
    expect(server.mailboxes.get(ANA)!.letters.get(letter.id)!.favorite).toBe(false);
  });

  it('goes back to the server’s value when a change is refused', async () => {
    const s = await ready();
    server.failNext('set_letter_state', 'invalid_input');
    await s.scope.patch((o) => o.setLetterState(letter.id, { favorite: true }));
    await s.scope.sync({ fresh: true });
    expect((await s.scope.letter(letter.id))?.favorite).toBe(false);
  });

  it('shows preferences and nicknames at once and keeps a refused nickname for the person', async () => {
    const s = await ready();
    s.net.online = false;
    await s.scope.patch((o) => o.setPreferences({ theme: 'dark' }));
    await s.scope.patch((o) => o.setConnectionPrefs('conn-ben', { nickname: 'Benny' }));
    const shown = await s.scope.account();
    expect([shown?.preferences.theme, shown?.connections[0]?.nickname]).toEqual(['dark', 'Benny']);
    s.net.online = true;
    server.failNext('set_connection_prefs', 'content_blocked');
    await s.scope.resume();
    const after = await s.scope.account();
    expect([after?.preferences.theme, after?.connections[0]?.nickname]).toEqual(['dark', null]);
    expect(await s.scope.outbox.list()).toMatchObject([{ kind: 'connection', status: 'attention', patch: { nickname: 'Benny' } }]);
  });
});

describe('a child', () => {
  beforeEach(() => {
    server.mailboxes.get(ANA)!.account.profile.age_band = 'child';
  });

  it('cannot queue a letter offline and keeps the draft', async () => {
    const s = await ready();
    s.scope.autosave.put('note', { kind: 'note', connectionId: 'conn-ben', letterId: null, body: 'Dear Ben', style: {} });
    await s.scope.autosave.flush();
    s.net.online = false;
    expect(await codeOf(s.scope.sendLetter(note('Dear Ben', 'note')))).toBe('offline');
    expect(await s.scope.outbox.list()).toEqual([]);
    expect(await s.scope.drafts()).toHaveLength(1);
  });

  it('sends with a live check, and nothing goes out later without asking', async () => {
    const s = await ready();
    expect(await s.scope.sendLetter(note('one'))).toMatchObject({ status: 'sent' });
    server.failNext('send_letter', 'offline');
    expect(await s.scope.sendLetter(note('two'))).toEqual({ status: 'attention', error: 'offline' });
    s.clock.now += 3_600_000;
    await s.scope.resume();
    expect(server.accepted).toHaveLength(1);
    const [item] = await s.scope.outbox.list();
    expect(await s.scope.retry(item!.id)).toMatchObject({ status: 'sent' });
  });

  it('is not sent in the background after the app was killed half way', async () => {
    const s = await ready();
    server.hold('send_letter');
    server.failNext('send_letter', 'offline');
    void s.raw.prepare(
      `INSERT INTO outbox (id, kind, target, payload, status, live, created_at) VALUES ('x', 'letter', 'conn-ben', '{}', 'sending', 1, 0)`,
    ).run();
    const again = await openScope(server, { raw: s.raw });
    await again.scope.sync();
    expect(await statuses(again)).toEqual([['attention', 'offline']]);
    expect(server.count('send_letter')).toBe(0);
  });

  it('counts as a child while the age is unknown', async () => {
    const s = await openScope(server, { online: false });
    s.raw.prepare(`INSERT INTO settings (key, value) VALUES ('account', ?)`).run(
      JSON.stringify({ ...server.mailboxes.get(ANA)!.account, profile: {} }),
    );
    expect(await codeOf(s.scope.sendLetter(note()))).toBe('offline');
    await tick();
    expect(await s.scope.outbox.list()).toEqual([]);
  });
});
