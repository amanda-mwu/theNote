/**
 * The data layer against the real local server: `supabase start`, then `npm test`.
 * Makes its own accounts through the public interface and deletes them at the end.
 */
import { spawnSync } from 'node:child_process';

import { createAuth, type AuthPort } from '@/data/auth';
import { createSupabase } from '@/data/client';
import { ChunkedStore } from '@/data/secureStore';
import { TERMS_VERSION } from '@/domain/limits';
import { Runtime } from '@/state/runtime';

import { MemoryStore, STYLE, codeOf, makeRuntime, tick, until } from './helpers';

const API = 'http://127.0.0.1:55321';
const MAIL = 'http://127.0.0.1:55324/api/v1';
/** The same on every computer: the default publishable key of the Supabase command line tool. */
const KEY = process.env.TEST_PUBLISHABLE_KEY ?? 'sb_publishable_ACJWlzQHlZjBrEguHvfOxg_3BJgxAaH';

// Jest has to know before it collects the tests, so this one request runs in a process of its own.
const probe = spawnSync(
  process.execPath,
  ['-e', `Promise.all([fetch('${API}/rest/v1/rpc/my_status', { method: 'POST', headers: { apikey: '${KEY}' }, signal: AbortSignal.timeout(4000) }),
    fetch('${MAIL}/messages?limit=1', { signal: AbortSignal.timeout(4000) })])
    .then(async ([a, b]) => process.stdout.write(b.ok && (await a.json()).code === '42501' ? 'up' : 'no server functions'), (e) => process.stdout.write(String(e.cause?.code ?? e)))`],
  { encoding: 'utf8' },
).stdout;
const live = probe === 'up';
if (!live) process.stdout.write(`\nLIVE TESTS NOT RUN: the local server is not available (${probe}). Start it with "supabase start".\n`);

const run = Math.random().toString(36).slice(2, 8);
const people: { runtime: Runtime; email: string }[] = [];

async function mailCount(email: string): Promise<number> {
  const reply = await fetch(`${MAIL}/search?query=${encodeURIComponent(`to:"${email}"`)}`);
  return ((await reply.json()) as { messages_count: number }).messages_count;
}
async function codeFor(email: string, after = 0): Promise<string> {
  for (let i = 0; i < 100; i++) {
    if ((await mailCount(email)) > after) break;
    await tick(100);
  }
  const reply = await fetch(`${MAIL}/search?query=${encodeURIComponent(`to:"${email}"`)}`);
  const { messages } = (await reply.json()) as { messages: { ID: string }[] };
  const message = (await (await fetch(`${MAIL}/message/${messages[0]!.ID}`)).json()) as { Text: string };
  return /\b\d{6}\b/.exec(message.Text)![0];
}

/** A phone: real sign-in and server, SQLite and secure storage from the helpers. */
function phone() {
  const parts = makeRuntime();
  const storage = new ChunkedStore(new MemoryStore());
  const auth: AuthPort = createAuth(createSupabase(API, KEY, storage), storage);
  const network = { dropReplies: 0, calls: [] as string[] };
  const wired: AuthPort = {
    ...auth,
    rpcFor: (userId) => {
      const rpc = auth.rpcFor(userId);
      return async (name, args) => {
        network.calls.push(name);
        const reply = await rpc(name, args);
        if (name === 'send_letter' && network.dropReplies-- > 0) throw new Error('connection lost');
        return reply;
      };
    },
  };
  const runtime = new Runtime({ ...parts.deps, auth: wired, now: Date.now });
  return { ...parts, runtime, auth: wired, network, state: () => runtime.store.getState() };
}

async function newPerson(name: string) {
  const p = phone();
  const email = `live-${run}-${people.length}${name.length}@example.com`;
  await p.runtime.start();
  await p.auth.requestCode(email, { purpose: 'signUp', ageBand: 'adult' });
  await p.runtime.signedIn(await p.auth.verifyCode(email, await codeFor(email)));
  expect(p.state().session.state).toBe('needsProfile');
  await p.runtime.call((api) => api.createProfile({ displayName: name, avatar: 'fox', birthMonth: '1990-01', termsVersion: TERMS_VERSION }));
  await p.runtime.refresh();
  await until(() => p.state().session.state === 'ready', `${name} ready`);
  people.push({ runtime: p.runtime, email });
  return { ...p, email };
}

(live ? describe : describe.skip)('against the local server', () => {
  jest.setTimeout(60_000);
  let ana: Awaited<ReturnType<typeof newPerson>>;
  let ben: Awaited<ReturnType<typeof newPerson>>;
  let connectionId: string;
  const all = (p: typeof ana) => p.runtime.scope().find({}, { limit: 100 });

  beforeAll(async () => {
    [ana, ben] = await Promise.all([newPerson('Ana'), newPerson('Bénédicte')]);
    await ana.runtime.call((api) => api.requestByNoteId(ben.state().account!.profile.note_id!));
    await ben.runtime.scope().pullAccount();
    const request = (await ben.runtime.scope().account())!.requests_in[0]!;
    await ben.runtime.call((api) => api.acceptRequest(request.id));
    await Promise.all([ana, ben].map((p) => p.runtime.scope().sync({ fresh: true })));
    connectionId = (await ana.runtime.scope().account())!.connections[0]!.id;
  });

  afterAll(async () => {
    for (const { runtime } of people) {
      if (runtime.store.getState().session.state !== 'signedOut') {
        await runtime.call((api) => api.deleteMyAccount());
        await runtime.leave();
      }
    }
  });

  it('delivers a letter exactly once when the reply is lost', async () => {
    ana.network.dropReplies = 1;
    const input = { kind: 'note', connectionId, body: 'Hello — déjà vu 👋🏽', style: STYLE } as const;
    expect(await ana.runtime.scope().sendLetter(input)).toEqual({ status: 'waiting' });
    // Straight to a second attempt: a sync would find the letter first and never repeat the id.
    const [item] = await ana.runtime.scope().outbox.list();
    expect(await ana.runtime.scope().retry(item!.id)).toMatchObject({ status: 'sent', letter: { id: item!.id } });
    expect(ana.network.calls.filter((name) => name === 'send_letter')).toHaveLength(2);
    await ana.runtime.scope().sync({ fresh: true });
    expect(await ana.runtime.scope().outbox.list()).toEqual([]);
    await ben.runtime.scope().sync({ fresh: true });
    const received = (await ben.runtime.scope().find({}, { query: 'deja' })).items;
    expect(received).toHaveLength(1);
    expect(received[0]!.letter).toMatchObject({ mine: false, body: input.body, opened_at: null });
    expect((await ana.runtime.scope().find({}, { query: 'benedicte' })).items).toHaveLength(1);
  });

  it('unlocks a stamp, carries a question and its answer, and keeps opening private', async () => {
    const sent = await ana.runtime.scope().sendLetter({ kind: 'question', connectionId, body: 'Ça va ?', style: STYLE });
    if (sent.status !== 'sent') throw new Error(sent.status);
    await ben.runtime.scope().sync({ fresh: true });
    await ben.runtime.scope().patch((o) => o.setLetterState(sent.letter.id, { opened: true, favorite: true }));
    await ben.runtime.scope().sync({ fresh: true });
    expect(await ben.runtime.scope().sendAnswer({ letterId: sent.letter.id, body: 'Oui', stationery: 'cloud' })).toMatchObject({ status: 'sent' });
    expect(await ben.runtime.scope().letter(sent.letter.id)).toMatchObject({ favorite: true, opened_at: expect.any(String) });
    await ana.runtime.scope().sync({ fresh: true });
    expect(await ana.runtime.scope().letter(sent.letter.id)).toMatchObject({ answer: { body: 'Oui' }, opened_at: null, favorite: false });
    expect((await ana.runtime.scope().account())!.stamps.unlocked.map((s) => s.stamp)).toContain('crane');
  });

  it('saves preferences and nicknames and understands refusals', async () => {
    const scope = ana.runtime.scope();
    await scope.patch((o) => o.setPreferences({ theme: 'dark' }));
    await scope.patch((o) => o.setConnectionPrefs(connectionId, { nickname: 'Bé', color: 'sage' }));
    await scope.sync({ fresh: true });
    expect(await scope.outbox.list()).toEqual([]);
    const account = (await scope.account())!;
    expect([account.preferences.theme, account.connections[0]!.nickname]).toEqual(['dark', 'Bé']);
    expect(await codeOf(ana.runtime.call((api) => api.redeemInvitation('2222222222')))).toBe('invalid_code');
    const stamped = await scope.sendLetter({ kind: 'note', connectionId, body: 'x', style: { ...STYLE, stamp: 'golden' } });
    expect(stamped).toEqual({ status: 'attention', error: 'stamp_locked' });
    const [item] = await scope.outbox.list();
    expect(await scope.cancel(item!.id)).toMatchObject({ status: 'draft' });
  });

  it('keeps a letter with its text when the connection ended while it waited', async () => {
    ana.runtime.setOnline(false);
    const input = { kind: 'note', connectionId, body: 'too late', style: STYLE } as const;
    expect(await ana.runtime.scope().sendLetter(input)).toEqual({ status: 'waiting' });
    await ben.runtime.call((api) => api.blockUser(ana.state().account!.profile.id));
    ana.runtime.setOnline(true);
    await ana.runtime.scope().sync({ fresh: true });
    await ana.runtime.scope().sync({ fresh: true });
    expect(await ana.runtime.scope().outbox.list()).toMatchObject([{ status: 'attention', error: 'not_connected', letter: { body: 'too late' } }]);
  });

  it('says the same about addresses with and without an account', async () => {
    const [known, unknown, child] = [ana.email, `live-${run}-nobody@example.com`, `live-${run}-child@example.com`];
    const before = await mailCount(known);
    const p = phone();
    await tick(1_100); // the server's pause between two codes
    expect(await codeOf(p.auth.requestCode(known, { purpose: 'signIn' }))).toBe('ok');
    expect(await codeOf(p.auth.requestCode(known, { purpose: 'signIn' }))).toBe('ok'); // too soon
    expect(await codeOf(p.auth.requestCode(unknown, { purpose: 'signIn' }))).toBe('ok');
    expect(await codeOf(p.auth.requestCode(child, { purpose: 'signUp', ageBand: 'child' }))).toBe('ok');
    expect(await codeOf(p.auth.verifyCode(known, '000000'))).toBe('wrong_code');
    expect(await codeOf(p.auth.verifyCode(unknown, '000000'))).toBe('wrong_code');
    expect(await codeFor(known, before)).toMatch(/^\d{6}$/);
    expect([await mailCount(unknown), await mailCount(child)]).toEqual([0, 0]);
  });

  it('signs out and wipes when this session is ended elsewhere', async () => {
    const other = phone();
    const before = await mailCount(ben.email);
    await tick(1_100);
    await other.auth.requestCode(ben.email, { purpose: 'signIn' });
    await other.runtime.signedIn(await other.auth.verifyCode(ben.email, await codeFor(ben.email, before)));
    await until(() => other.state().session.state === 'ready');
    expect(await other.runtime.call((api) => api.listSessions())).toHaveLength(2);
    await ben.runtime.call((api) => api.revokeOtherSessions());
    await other.runtime.scope().sync({ fresh: true });
    await until(() => other.state().session.state === 'signedOut' && other.files.files.size === 0, 'wipe');
    expect(ben.state().session.state).toBe('ready');
  });

  it('exports, then deletes the account; the letters disappear from the other phone', async () => {
    expect(JSON.stringify(await ana.runtime.call((api) => api.exportMyData()))).toContain('Ça va ?');
    await ana.runtime.call((api) => api.deleteMyAccount());
    await ana.runtime.leave();
    expect(ana.files.files.size).toBe(0);
    await ben.runtime.scope().sync({ fresh: true });
    expect((await all(ben)).items).toEqual([]);
  });
});
