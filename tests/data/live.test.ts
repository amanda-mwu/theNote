/**
 * The data layer against the real local server: `supabase start`, then `npm test`.
 * Makes its own accounts through the public interface and removes them at the end.
 */
import { spawnSync } from 'node:child_process';

import { Client } from 'pg';

import { SESSION_KEY, createAuth, type AuthPort } from '@/data/auth';
import { createSupabase } from '@/data/client';
import { ChunkedStore } from '@/data/secureStore';
import { STAMPS } from '@/domain/catalog';
import { TERMS_VERSION } from '@/domain/limits';
import type { AgeBand } from '@/domain/types';
import { Runtime } from '@/state/runtime';

import { createApi, type Api } from '@/data/api';

import { MemoryStore, STYLE, codeOf, makeRuntime, tick, until } from './helpers';
import { REPLIES, ReplyCheck } from './shapes';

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
const consents: string[] = [];
/** Sees every reply that any test here gets. */
const replies = new ReplyCheck();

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
  return /\b\d{8}\b/.exec(message.Text)![0];
}

/** A phone: real sign-in and server, SQLite and secure storage from the helpers. */
function phone() {
  const parts = makeRuntime();
  const storage = new ChunkedStore(new MemoryStore());
  const auth: AuthPort = createAuth(createSupabase(API, KEY, storage), storage);
  /** `pageSize` makes pages smaller than the app's; `cutAfterPages` ends the connection after so many of them. */
  const network = { dropReplies: 0, calls: [] as string[], pageSize: 0, cutAfterPages: Infinity };
  const wired: AuthPort = {
    ...auth,
    rpcFor: (userId) => {
      const rpc = auth.rpcFor(userId);
      return async (name, args) => {
        network.calls.push(name);
        const isPage = name === 'sync_letters';
        if (isPage && network.cutAfterPages-- <= 0) throw new Error('connection lost');
        const reply = await rpc(name, isPage && network.pageSize ? { ...args, p_limit: network.pageSize } : args);
        replies.add(name, reply);
        if (name === 'send_letter' && network.dropReplies-- > 0) throw new Error('connection lost');
        return reply;
      };
    },
  };
  const runtime = new Runtime({ ...parts.deps, auth: wired, now: Date.now });
  return { ...parts, runtime, storage, auth: wired, network, state: () => runtime.store.getState() };
}

/** Birth month of someone who turned this age some months ago. */
function born(age: number) {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear() - age, now.getUTCMonth() - 6, 1)).toISOString().slice(0, 7);
}

let addresses = 0;
const newAddress = () => `live-${run}-${++addresses}@example.com`;

/** Signed in with a code from the mail, without a profile yet. */
async function signUp(ageBand: AgeBand = 'adult', email = newAddress(), prepare: (p: ReturnType<typeof phone>) => void = () => undefined) {
  const p = phone();
  prepare(p);
  await p.runtime.start();
  await p.auth.requestCode(email, { purpose: 'signUp', ageBand });
  await p.runtime.signedIn(await p.auth.verifyCode(email, await codeFor(email)));
  people.push({ runtime: p.runtime, email });
  return { ...p, email };
}
type Phone = Awaited<ReturnType<typeof signUp>>;

/** Signs in to an account that exists, as on a new phone or after somebody else used this one. */
async function signInOn(p: ReturnType<typeof phone>, email: string) {
  const before = await mailCount(email);
  await tick(1_100); // the server's pause between two codes
  await p.auth.requestCode(email, { purpose: 'signIn' });
  await p.runtime.signedIn(await p.auth.verifyCode(email, await codeFor(email, before)));
  await until(() => p.state().session.state === 'ready', 'signed in');
}

async function createProfile(p: Phone, displayName: string, birthMonth: string, enrollmentId?: string, pairingCode?: string) {
  await p.runtime.call((api) => api.createProfile({ displayName, avatar: 'fox', birthMonth, enrollmentId, pairingCode, termsVersion: TERMS_VERSION }));
  await p.runtime.refresh();
  await until(() => p.state().session.state === 'ready', `${displayName} ready`);
}

async function newPerson(name: string, prepare?: (p: ReturnType<typeof phone>) => void) {
  const p = await signUp('adult', newAddress(), prepare);
  expect(p.state().session.state).toBe('needsProfile');
  await createProfile(p, name, '1990-01');
  return p;
}

async function grantConsent(guardian: Phone) {
  const { consent_id, mode } = await guardian.runtime.call((api) => api.consentStart('live-1'));
  consents.push(consent_id);
  expect(mode).toBe('test');
  expect(await guardian.runtime.call((api) => api.consentStatus(consent_id))).toMatchObject({ status: 'pending' });
  await guardian.runtime.call((api) => api.consentTestApprove(consent_id));
  expect(await guardian.runtime.call((api) => api.consentStatus(consent_id))).toMatchObject({ status: 'granted' });
  return consent_id;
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
    // Directly, so that nothing stays behind after a failure either. Only what this run made.
    const db = new Client('postgresql://postgres:postgres@127.0.0.1:55322/postgres');
    await db.connect();
    try {
      await db.query('delete from auth.users where email = any($1)', [people.map((p) => p.email)]);
      await db.query('delete from private.consents where id = any($1)', [consents]);
    } finally {
      await db.end();
    }
  });

  it('delivers a letter exactly once when the reply is lost', async () => {
    ana.network.dropReplies = 1;
    const input = { kind: 'note', connectionId, body: 'Hello — déjà vu 👋🏽', style: STYLE } as const;
    expect(await ana.runtime.scope().sendLetter(input)).toEqual({ status: 'waiting', itemId: expect.any(String) });
    // Straight to a second attempt: a sync would find the letter first and never repeat the id.
    const [item] = await ana.runtime.scope().outbox.list();
    expect(await ana.runtime.scope().retry(item!.id)).toMatchObject({ status: 'sent', letter: { id: item!.id } });
    expect(ana.network.calls.filter((name) => name === 'send_letter')).toHaveLength(2);
    await ana.runtime.scope().sync({ fresh: true });
    expect(await ana.runtime.scope().outbox.list()).toEqual([]);
    await ben.runtime.scope().sync({ fresh: true });
    expect((await ben.runtime.scope().find({}, { query: 'deja' })).items).toEqual([]); // sealed
    const received = (await ben.runtime.scope().find({}, { query: 'ana' })).items;
    expect(received).toHaveLength(1);
    expect(received[0]!.letter).toMatchObject({ mine: false, body: input.body, opened_at: null });
    expect((await ana.runtime.scope().find({}, { query: 'benedicte' })).items).toHaveLength(1);
  });

  it('carries a question and its answer, and keeps opening private', async () => {
    const sent = await ana.runtime.scope().sendLetter({ kind: 'question', connectionId, body: 'Ça va ?', style: STYLE });
    if (sent.status !== 'sent') throw new Error(sent.status);
    await ben.runtime.scope().sync({ fresh: true });
    await ben.runtime.scope().patch((o) => o.setLetterState(sent.letter.id, { opened: true, favorite: true }));
    await ben.runtime.scope().sync({ fresh: true });
    expect(await ben.runtime.scope().sendAnswer({ letterId: sent.letter.id, body: 'Oui', stationery: 'cloud' })).toMatchObject({ status: 'sent' });
    expect(await ben.runtime.scope().letter(sent.letter.id)).toMatchObject({ favorite: true, opened_at: expect.any(String) });
    await ana.runtime.scope().sync({ fresh: true });
    expect(await ana.runtime.scope().letter(sent.letter.id)).toMatchObject({ answer: { body: 'Oui' }, opened_at: null, favorite: false });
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
    // Every stamp in the app is known to the server from the first letter on; another one is refused.
    for (const stamp of STAMPS) expect(await scope.sendLetter({ kind: 'note', connectionId, body: stamp, style: { ...STYLE, stamp } })).toMatchObject({ status: 'sent', letter: { stamp } });
    const refused = await scope.sendLetter({ kind: 'note', connectionId, body: 'x', style: { ...STYLE, stamp: 'none' as never } });
    expect(refused).toEqual({ status: 'attention', itemId: expect.any(String), error: 'invalid_input' });
    const [item] = await scope.outbox.list();
    expect(await scope.cancel(item!.id)).toMatchObject({ status: 'draft' });
  });

  it('restores everything on a new phone, keeps both in step, and keeps two accounts on one phone apart', async () => {
    const [mine, his] = [ana.runtime.scope(), ben.runtime.scope()];
    const write = async (from: typeof mine, kind: 'note' | 'question', body: string) => {
      const id = (await from.account())!.connections[0]!.id;
      const sent = await from.sendLetter({ kind, connectionId: id, body, style: STYLE });
      if (sent.status !== 'sent') throw new Error(sent.status);
      return sent.letter.id;
    };
    const [liked, stored, dropped, question] = [
      await write(his, 'note', 'liked'), await write(his, 'note', 'put away'), await write(his, 'note', 'thrown away'),
      await write(his, 'question', 'Und du?'),
    ];
    await mine.sync({ fresh: true });
    await mine.patch((o) => o.setLetterState(liked, { opened: true, favorite: true }));
    await mine.patch((o) => o.setLetterState(stored, { archived: true, later: true }));
    await mine.patch((o) => o.setLetterState(dropped, { deleted: true }));
    expect(await mine.sendAnswer({ letterId: question, body: 'Mir geht es gut', stationery: 'cloud' })).toMatchObject({ status: 'sent' });
    await mine.sync({ fresh: true });

    // The first download is cut off after one page, and goes on from there.
    const second = phone();
    Object.assign(second.network, { pageSize: 2, cutAfterPages: 1 });
    await signInOn(second, ana.email);
    await until(() => second.state().sync.error !== null, 'cut off');
    const count = async (p: ReturnType<typeof phone>) => (await p.runtime.scope().find({}, { limit: 100 })).items.length;
    expect(await count(second)).toBe(2);
    second.network.cutAfterPages = Infinity;
    await second.runtime.scope().sync({ fresh: true });

    const everything = async (p: ReturnType<typeof phone>) => {
      await p.runtime.scope().sync({ fresh: true });
      return { account: await p.runtime.scope().account(), letters: (await p.runtime.scope().find({}, { limit: 100 })).items };
    };
    const [old, fresh] = [await everything(ana), await everything(second)];
    expect(fresh).toEqual(old);
    expect(fresh.letters.length).toBeGreaterThan(4);
    const byId = new Map(fresh.letters.map((i) => [i.letter.id, i.letter]));
    expect(byId.get(liked)).toMatchObject({ favorite: true, opened_at: expect.any(String), archived: false });
    expect(byId.get(stored)).toMatchObject({ archived: true, later: true, opened_at: null });
    expect(byId.get(question)).toMatchObject({ answer: { body: 'Mir geht es gut', stationery: 'cloud' } });
    expect(byId.has(dropped)).toBe(false);
    expect(fresh.account).toMatchObject({ preferences: { theme: 'dark' }, connections: [{ nickname: 'Bé', color: 'sage' }] });
    expect((await second.runtime.scope().find({ archived: true }, { query: 'BE' })).items).toHaveLength(1);

    // A change on either phone reaches the other.
    await second.runtime.scope().patch((o) => o.setLetterState(liked, { favorite: false }));
    await second.runtime.scope().sync({ fresh: true });
    await mine.patch((o) => o.setLetterState(stored, { deleted: true }));
    await mine.sync({ fresh: true });
    const [a, b] = [await everything(ana), await everything(second)];
    expect(b).toEqual(a);
    expect(a.letters.find((i) => i.letter.id === liked)?.letter.favorite).toBe(false);
    expect(a.letters.some((i) => i.letter.id === stored)).toBe(false);

    // Somebody else signs in on that phone, then the first person again.
    await second.runtime.leave();
    expect([second.files.files.size, second.state().account]).toEqual([0, null]);
    await signInOn(second, ben.email);
    const others = await everything(second);
    expect(others).toEqual(await everything(ben));
    expect(others.account!.connections[0]!.nickname).toBeNull();
    expect(others.letters.find((i) => i.letter.id === stored)?.letter).toMatchObject({ mine: true, archived: false, opened_at: null });
    await second.runtime.leave();
    await signInOn(second, ana.email);
    expect(await everything(second)).toEqual(await everything(ana));
    await second.runtime.leave();
  });

  it('keeps a letter with its text when the connection ended while it waited', async () => {
    ana.runtime.setOnline(false);
    const input = { kind: 'note', connectionId, body: 'too late', style: STYLE } as const;
    expect(await ana.runtime.scope().sendLetter(input)).toEqual({ status: 'waiting', itemId: expect.any(String) });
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
    expect(await codeOf(p.auth.verifyCode(known, '00000000'))).toBe('wrong_code');
    expect(await codeOf(p.auth.verifyCode(unknown, '00000000'))).toBe('wrong_code');
    expect(await codeFor(known, before)).toMatch(/^\d{8}$/);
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

  it('agrees to the terms, and only to the current ones', async () => {
    await ana.runtime.call((api) => api.acceptTerms(TERMS_VERSION));
    await ana.runtime.scope().pullAccount();
    expect((await ana.runtime.scope().account())!.profile.terms_version).toBe(TERMS_VERSION);
    expect(ana.state().needsTerms).toBe(false);
    expect(await codeOf(ana.runtime.call((api) => api.acceptTerms('1999-01-1')))).toBe('invalid_input');
  });

  it('lowers an account to the age the store knows', async () => {
    const tim = await newPerson('Tim', (p) => (p.signal.maxAge = 17));
    await until(() => tim.state().account?.profile.age_band === 'teen', 'age signal');
    expect(tim.state().account!.profile.note_id).toBeNull();
  });

  it('gives an account locked by its age a guardian only when the person agrees', async () => {
    const gia = await newPerson('Gia');
    const lee = await signUp('adult', newAddress(), (p) => (p.signal.maxAge = 12));
    await lee.runtime.call((api) => api.createProfile({ displayName: 'Lee', avatar: 'fox', birthMonth: '1990-01', termsVersion: TERMS_VERSION }));
    await lee.runtime.refresh();
    await until(() => lee.state().session.state === 'consentRequired' && lee.files.files.size === 0, 'locked by age');
    const consentId = await grantConsent(gia);
    const { enrollment_id, pairing_code } = await gia.runtime.call((api) => api.childEnroll(consentId, lee.email, 'Lee'));
    await lee.runtime.refresh();
    expect(lee.state().session).toMatchObject({ state: 'consentRequired', enrollments: [{ enrollment_id, guardian_name: 'Gia' }] });
    expect(JSON.stringify(lee.state().session)).not.toContain(pairing_code);
    const wrong = pairing_code === '000000' ? '111111' : '000000';
    for (let i = 0; i < 5; i++) expect(await codeOf(lee.runtime.call((api) => api.acceptGuardian(enrollment_id, wrong)))).toBe('wrong_code');
    // Five misses use the code up, the right one included.
    expect(await codeOf(lee.runtime.call((api) => api.acceptGuardian(enrollment_id, pairing_code!)))).toBe('wrong_code');
    const fresh = await gia.runtime.call((api) => api.childNewPairingCode(enrollment_id));
    await lee.runtime.call((api) => api.acceptGuardian(enrollment_id, fresh.pairing_code));
    await lee.runtime.refresh();
    expect(lee.state()).toMatchObject({ session: { state: 'ready', enrollments: [] }, account: { profile: { age_band: 'child' }, guardian: { display_name: 'Gia' } } });
  });

  it('takes a child from enrolment to friends, withdrawn and renewed consent, and deletion', async () => {
    const gia = await newPerson('Gia');
    const olaf = await newPerson('Olaf');
    const children = async () => {
      await gia.runtime.scope().pullAccount();
      return (await gia.runtime.scope().account())!.children;
    };

    // The child sees who enrolled them and nothing is linked before they agree.
    const email = newAddress();
    const consentId = await grantConsent(gia);
    const { enrollment_id, pairing_code } = await gia.runtime.call((api) => api.childEnroll(consentId, email, 'Kim'));
    expect(pairing_code).toMatch(/^\d{6}$/);
    const kim = await signUp('child', email);
    expect(kim.state().session).toMatchObject({
      state: 'childEnrolled', enrollments: [{ enrollment_id, guardian_name: 'Gia', guardian_email_hint: expect.stringMatching(/^li•+@example\.com$/), display_name: 'Kim' }],
    });
    expect(await children()).toMatchObject([{ status: 'invited', child_id: null, pairing_code }]);
    const create = (birthMonth: string, enrollmentId?: string, pairingCode?: string) =>
      codeOf(kim.runtime.call((api) => api.createProfile({ displayName: 'Kim', avatar: 'fox', birthMonth, enrollmentId, pairingCode, termsVersion: TERMS_VERSION })));
    expect(await create(born(12))).toBe('guardian_required');
    expect(await create(born(15))).toBe('guardian_required');
    expect(await create(born(12), enrollment_id)).toBe('wrong_code');
    expect(await create(born(12), enrollment_id, pairing_code === '000000' ? '111111' : '000000')).toBe('wrong_code');
    await createProfile(kim, 'Kim', born(12), enrollment_id, pairing_code!);
    expect((await children())[0]!.pairing_code ?? null).toBeNull();
    expect(kim.state().account).toMatchObject({ profile: { age_band: 'child', note_id: null }, guardian: { display_name: 'Gia' } });
    const childId = kim.state().account!.profile.id;

    // An adult's invitation: the child is told, and the guardian decides.
    const { code } = await olaf.runtime.call((api) => api.createInvitation());
    expect(await kim.runtime.call((api) => api.redeemInvitation(code))).toEqual({ ok: false, requestId: null, otherIsAdult: true });
    const redeemed = await kim.runtime.call((api) => api.redeemInvitation(code, { adultConfirmed: true }));
    expect(redeemed).toEqual({ ok: true, requestId: expect.any(String), otherIsAdult: true });
    // The adult is not told that a guardian decides: that would say the other person is 12.
    expect(await olaf.runtime.call((api) => api.acceptRequest(redeemed.requestId!))).toMatchObject({ needs_guardian: false });
    await kim.runtime.scope().pullAccount();
    expect((await kim.runtime.scope().account())!.connections).toEqual([]);
    const [pending] = (await children())[0]!.pending;
    expect(pending).toMatchObject({ display_name: 'Olaf', other_is_adult: true });
    await gia.runtime.call((api) => api.childDecideRequest(pending!.id, true));
    await kim.runtime.scope().pullAccount();
    const friend = (await kim.runtime.scope().account())!.connections[0]!;
    expect(friend).toMatchObject({ display_name: 'Olaf', active: true });
    expect(await kim.runtime.scope().sendLetter({ kind: 'note', connectionId: friend.id, body: 'Hi Olaf', style: STYLE })).toMatchObject({ status: 'sent' });
    expect(JSON.stringify(await gia.runtime.call((api) => api.childExport(childId)))).toContain('Hi Olaf');

    // Consent withdrawn: access and local data end at once. The same guardian, already agreed to, can renew it.
    await gia.runtime.call((api) => api.childRevokeConsent(childId));
    await kim.runtime.scope().sync({ fresh: true });
    await until(() => kim.state().session.state === 'consentRequired' && kim.files.files.size === 0, 'locked and wiped');
    expect(kim.state().session.enrollments).toEqual([]);
    const renewed = await grantConsent(gia);
    await gia.runtime.call((api) => api.childEnroll(renewed, email, 'Kim'));
    await kim.runtime.refresh();
    expect(kim.state().session.state).toBe('ready');

    await gia.runtime.call((api) => api.childDelete(childId));
    await kim.runtime.scope().sync({ fresh: true });
    await until(() => kim.state().session.state === 'signedOut' && kim.files.files.size === 0, 'child deleted');
  });

  it('lets a suspended guardian release the child', async () => {
    const gia = await newPerson('Gia');
    const email = newAddress();
    const { enrollment_id, pairing_code } = await gia.runtime.call(async (api) => api.childEnroll(await grantConsent(gia), email, 'Kim'));
    const kim = await signUp('child', email);
    await createProfile(kim, 'Kim', born(12), enrollment_id, pairing_code!);
    const childId = kim.state().account!.profile.id;
    await gia.runtime.call((api) => api.childRevokeConsent(childId));
    const db = new Client('postgresql://postgres:postgres@127.0.0.1:55322/postgres');
    await db.connect();
    await db.query(`update private.profiles set status = 'suspended' where id = $1`, [gia.state().session.userId]).finally(() => db.end());
    await gia.runtime.refresh();
    expect(gia.state()).toMatchObject({ scope: null, session: { state: 'suspended', children: [{ child_id: childId, status: 'consent_revoked' }] } });
    await gia.runtime.call((api) => api.childRelease(childId));
    await gia.runtime.refresh();
    expect(gia.state().session).toMatchObject({ state: 'suspended', children: [] });
  });

  it('keeps a renewed sign-in, and the one after it', async () => {
    const mia = await newPerson('Mia');
    const tokens = [await mia.storage.get(SESSION_KEY)];
    for (let i = 0; i < 2; i++) {
      expect(await mia.auth.refresh()).toBe(true);
      tokens.push(await mia.storage.get(SESSION_KEY));
    }
    expect(new Set(tokens.map((raw) => (JSON.parse(raw!) as { refresh_token: string }).refresh_token)).size).toBe(3);
  });

  it('moves an account to another address with a code from each mailbox, and keeps the phone as it is', async () => {
    const eve = await newPerson('Eve');
    const taken = await newPerson('Taken');
    const tablet = phone();
    await signInOn(tablet, eve.email);
    const scope = eve.runtime.scope();
    await scope.patch((o) => o.setPreferences({ theme: 'dark' }));
    const newEmail = newAddress();
    people.push({ runtime: eve.runtime, email: newEmail });
    const ask = async (address: string) => {
      const before = await Promise.all([mailCount(eve.email), mailCount(address)]);
      await tick(1_100);
      await eve.auth.requestEmailChange(address);
      return () => Promise.all([codeFor(eve.email, before[0]), codeFor(address, before[1])]);
    };
    const confirm = (oldCode: string, newCode: string, auth = eve.auth) => auth.confirmEmailChange({ newEmail, oldCode, newCode });
    const other = (code: string) => (code === '00000000' ? '11111111' : '00000000');

    // Somebody's address: the same end, and no mail to anyone.
    const mails = [await mailCount(eve.email), await mailCount(taken.email)];
    await ask(taken.email);
    await tick(500);
    expect([await mailCount(eve.email), await mailCount(taken.email)]).toEqual(mails);

    // The app closes when only one of the two was right: nothing changed, and asking again starts over.
    let [oldCode, newCode] = await (await ask(newEmail))();
    expect(await codeOf(confirm(oldCode, other(newCode)))).toBe('wrong_code');
    expect(await eve.auth.current()).toMatchObject({ email: eve.email });
    [oldCode, newCode] = await (await ask(newEmail))();
    // One right code each time, in either order, is enough.
    expect(await codeOf(confirm(other(oldCode), newCode))).toBe('wrong_code');
    expect(await eve.runtime.call((api) => api.listSessions())).toHaveLength(2); // a wrong code signs nobody out
    const { user, othersSignedOut } = await confirm(oldCode, newCode);
    expect(othersSignedOut).toBe(true);
    await eve.runtime.signedIn(user);
    expect(eve.state().session).toMatchObject({ state: 'ready', email: newEmail });
    expect(await eve.auth.current()).toMatchObject({ email: newEmail });
    expect(eve.runtime.scope()).toBe(scope);
    await tick(20);
    await scope.sync({ fresh: true });
    expect(eve.state().sync.error).toBeNull();
    expect((await scope.account())!.preferences.theme).toBe('dark');
    expect(await eve.runtime.call((api) => api.listSessions())).toMatchObject([{ current: true }]);
    await tablet.runtime.scope().sync({ fresh: true });
    await until(() => tablet.state().session.state === 'signedOut' && tablet.files.files.size === 0, 'the tablet is signed out');
    expect(eve.state().session.state).toBe('ready');

    // The new address signs in, the old one no longer does.
    const second = phone();
    await signInOn(second, newEmail);
    expect(second.state().account!.profile.id).toBe(eve.state().account!.profile.id);
    const before = await mailCount(eve.email);
    await tick(1_100);
    await second.auth.requestCode(eve.email, { purpose: 'signIn' });
    await tick(500);
    expect(await mailCount(eve.email)).toBe(before);
    await second.runtime.leave();
  });

  it('brings somebody back whose mailbox is gone, with the code they kept', async () => {
    const ida = await newPerson('Ida');
    await ida.runtime.scope().patch((o) => o.setPreferences({ theme: 'dark' }));
    await ida.runtime.scope().sync({ fresh: true });
    await ida.runtime.call((api) => api.createRecoveryCode());
    await ida.runtime.scope().sync({ fresh: true });
    expect(ida.state().account!.recovery_waiting).toEqual((await ida.runtime.call((api) => api.recoveryCodeStatus())).waiting);
    await ida.runtime.call((api) => api.removeRecoveryCode());
    await ida.runtime.scope().sync({ fresh: true });
    expect(ida.state().account!.recovery_waiting).toBeNull();
    const { code, made_on } = await ida.runtime.call((api) => api.createRecoveryCode());
    const db = new Client('postgresql://postgres:postgres@127.0.0.1:55322/postgres');
    await db.connect();
    await db.query(`update private.recovery_codes set works_from = works_from - interval '7 days' where user_id = $1`, [ida.state().session.userId]).finally(() => db.end());
    expect(await ida.runtime.call((api) => api.recoveryCodeStatus())).toEqual({ working: { made_on }, waiting: null });
    const newEmail = newAddress();
    people.push({ runtime: ida.runtime, email: newEmail });

    const p = phone();
    await p.runtime.start();
    // Wrong, or for an address with an account: the same end. The one gets no mail, the other its usual sign-in code.
    expect(await codeOf(p.auth.requestRecovery('2'.repeat(24), newEmail))).toBe('ok');
    expect(await codeOf(p.auth.requestRecovery(code, ben.email))).toBe('ok');
    const mailed = await codeFor(ben.email, 1);
    expect(await codeOf(p.auth.finishRecovery({ recoveryCode: code, newEmail: ben.email, mailedCode: mailed }))).toBe('profile_exists');
    expect(await mailCount(newEmail)).toBe(0);

    const typed = code.toLowerCase().match(/.{4}/g)!.join(' ');
    expect(await codeOf(p.auth.requestRecovery(typed, newEmail))).toBe('ok');
    const first = await codeFor(newEmail);
    const recover = (mailedCode: string) => p.auth.finishRecovery({ recoveryCode: typed, newEmail, mailedCode });
    expect(await codeOf(recover(first === '00000000' ? '11111111' : '00000000'))).toBe('wrong_code');
    expect(await recover(first)).toEqual({ moved: true, codeSent: true });
    // The app never took the temporary sign-up for an account.
    expect([await p.auth.current(), p.state().session.state]).toEqual([null, 'signedOut']);

    await p.runtime.signedIn(await p.auth.verifyCode(newEmail, await codeFor(newEmail, 1)));
    await until(() => p.state().session.state === 'ready', 'back');
    expect(p.state().account).toMatchObject({ profile: { id: ida.state().account!.profile.id, display_name: 'Ida' }, preferences: { theme: 'dark' } });
    expect(await p.runtime.call((api) => api.recoveryCodeStatus())).toEqual({ working: null, waiting: null });
    await ida.runtime.scope().sync({ fresh: true });
    await until(() => ida.state().session.state === 'signedOut' && ida.files.files.size === 0, 'the old phone is signed out');
    await p.runtime.leave();
  });

  it('exports, then deletes the account; the letters disappear from the other phone', async () => {
    const exported = JSON.stringify(await ana.runtime.call((api) => api.exportMyData()));
    expect(exported).toContain('Ça va ?');
    expect(exported).toContain(ana.email);
    await ana.runtime.call((api) => api.deleteMyAccount());
    await ana.runtime.leave();
    expect(ana.files.files.size).toBe(0);
    await ben.runtime.scope().sync({ fresh: true });
    const left = (await all(ben)).items.map((i) => i.letter);
    // What Ben wrote stays with him; nothing Ana wrote does, her answer included.
    expect(left.map((l) => [l.mine, l.answer])).toEqual(Array.from({ length: 4 }, () => [true, null]));
  });

  describe('what the app expects of the server', () => {
    const db = new Client('postgresql://postgres:postgres@127.0.0.1:55322/postgres');
    const reports: string[] = [];
    beforeAll(() => db.connect());
    afterAll(async () => {
      await db.query('delete from private.reports where id = any($1)', [reports]);
      await db.end();
    });

    it('every function exists with the arguments the app sends', async () => {
      const calls: { name: string; args: string[] }[] = [];
      const api = createApi(async (name, args = {}) => {
        calls.push({ name, args: Object.keys(args) });
        return {};
      });
      // Serves as a text and as an object with the optional parts.
      const anything = Object.assign(Object('x') as object, { pairingCode: '1', adultConfirmed: true });
      const functions = Object.values(api) as ((...args: unknown[]) => Promise<unknown>)[];
      for (const call of functions) await call(anything, anything, anything);
      expect(new Set(calls.map((c) => c.name)).size).toBe(functions.length);
      const { rows } = await db.query<{ name: string; args: string[]; required: number }>(
        `select proname as name, coalesce(proargnames, '{}') as args, pronargs - pronargdefaults as required
         from pg_proc where pronamespace = 'public'::regnamespace`);
      const wrong = calls.filter(({ name, args }) => {
        const found = rows.find((r) => r.name === name);
        return !found || args.some((a) => !found.args.includes(a)) || found.args.slice(0, found.required).some((a) => !args.includes(a));
      });
      expect(wrong).toEqual([]);
    });

    it('every reply has the fields the app reads', async () => {
      const [uma, gia] = await Promise.all([newPerson('Uma'), newPerson('Gia')]);
      const teen = await signUp('teen');
      await createProfile(teen, 'Tia', born(15));
      const ask = <T,>(p: Phone, task: (api: Api) => Promise<T>) => p.runtime.call(task);
      const pull = async (p: Phone) => {
        await p.runtime.scope().sync({ fresh: true });
        return (await p.runtime.scope().account())!;
      };
      const invite = async (from: Phone, to: Phone) => {
        const { code } = await ask(from, (api) => api.createInvitation());
        return ask(to, (api) => api.redeemInvitation(code, { adultConfirmed: true }));
      };

      // Two friends with everything filled in.
      await invite(gia, uma);
      const { requests_in, requests_out } = { ...(await pull(gia)), requests_out: (await pull(uma)).requests_out };
      expect(requests_out).toHaveLength(1);
      await ask(gia, (api) => api.acceptRequest(requests_in[0]!.id));
      const friend = (await pull(uma)).connections[0]!;
      await ask(uma, (api) => api.setConnectionPrefs(friend.id, {
        nickname: 'G', label: 'custom', label_custom: 'Choir', color: 'sage', stationery: 'cloud', favorite: true, muted: true,
      }));
      await uma.runtime.scope().sendLetter({ kind: 'note', connectionId: friend.id, body: 'Hi', style: STYLE });
      const letter = (await uma.runtime.scope().find({})).items[0]!.letter.id;
      await ask(uma, (api) => api.setLetterState(letter, { deleted: true }));
      await ask(uma, (api) => api.rotateNoteId());
      await ask(uma, (api) => api.createInvitation());
      await pull(uma);

      // A young person is told about adults; a report, a block and a warning from the team.
      await invite(teen, uma);
      const [stranger] = (await pull(teen)).requests_in;
      expect(stranger).toMatchObject({ other_is_adult: true });
      reports.push((await ask(teen, (api) => api.report({ userId: stranger!.id, letterId: null, reason: 'spam', details: '' }))).id);
      await ask(teen, (api) => api.blockUser(stranger!.id));
      await db.query('insert into private.notices (user_id) values ($1)', [teen.state().session.userId]);
      await pull(teen);

      // A child with a friend, one who asks, and an invitation from the guardian.
      const email = newAddress();
      const { enrollment_id, pairing_code } = await ask(gia, async (api) => api.childEnroll(await grantConsent(gia), email, 'Kim'));
      await pull(gia);
      await gia.runtime.refresh();
      const kim = await signUp('child', email);
      await createProfile(kim, 'Kim', born(12), enrollment_id, pairing_code!);
      const childId = kim.state().session.userId!;
      await ask(gia, (api) => api.childCreateInvitation(childId));
      const { code } = await ask(uma, (api) => api.createInvitation());
      const { requestId } = await ask(kim, (api) => api.redeemInvitation(code, { adultConfirmed: true }));
      await ask(uma, (api) => api.acceptRequest(requestId!));
      const waiting = (await pull(gia)).children[0]!.pending;
      await ask(gia, (api) => api.childDecideRequest(waiting[0]!.id, true));
      const { code: second } = await ask(teen, (api) => api.createInvitation());
      const asked = await ask(kim, (api) => api.redeemInvitation(second));
      await ask(teen, (api) => api.acceptRequest(asked.requestId!));
      await pull(gia);
      await db.query(`update private.profiles set status = 'suspended' where id = $1`, [gia.state().session.userId]);
      await gia.runtime.refresh();
      expect(gia.state().session.children).toHaveLength(1);

      expect([...replies.problems]).toEqual([]);
      expect(Object.keys(REPLIES).filter((name) => !replies.names.has(name))).toEqual([]);
      // `url` comes from a real consent service only.
      expect(replies.empty()).toEqual(['consent_start.url']);
    });
  });
});
