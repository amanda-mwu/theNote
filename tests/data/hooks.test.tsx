import { act, renderHook, waitFor } from '@testing-library/react-native';

import { actions, draftSlot, useAccount, useArchive, useDraft, useDrafts, useLetter, useMailbox, useQuestions, useSession } from '@/data';
import { setAppForTests } from '@/state/app';

import { ANA, BEN, STYLE, codeOf, makeLetter, makeRuntime, tick, until } from './helpers';

const ana = { id: ANA, email: 'ana@example.test' };
const question = makeLetter({ kind: 'question', body: 'Ça va?', sent_at: '2026-12-05T00:00:00Z' });

async function setup(count = 0) {
  const t = makeRuntime();
  t.server.add(ANA, 'adult', [question, ...Array.from({ length: count }, (_, i) => makeLetter({ body: `note ${i}` }))]);
  t.server.add(BEN);
  t.auth.user = ana;
  setAppForTests(t.runtime);
  await t.runtime.start();
  await t.runtime.scope().sync();
  return t;
}
afterEach(() => setAppForTests(null));

it('shows letters, marks matches and follows changes', async () => {
  const t = await setup();
  const { result } = await renderHook(() => ({
    mailbox: useMailbox(), archive: useArchive('ca'), toAnswer: useQuestions('toAnswer'), letter: useLetter(question.id), account: useAccount(),
  }));
  await waitFor(() => expect(result.current.mailbox.items).toHaveLength(1));
  expect(result.current.archive.items?.[0]?.ranges.body).toEqual([[0, 2]]);
  expect(result.current.account?.profile.id).toBe(ANA);
  await act(async () => {
    await actions.setLetterState(question.id, { archived: true, opened: true });
    await t.runtime.scope().sync();
  });
  await waitFor(() => expect(result.current.mailbox.items).toEqual([]));
  expect(result.current.letter?.opened_at).not.toBeNull();
  expect(result.current.archive.items).toHaveLength(1);
  expect(result.current.toAnswer.items).toEqual([]);
});

it('loads further pages', async () => {
  await setup(70);
  const { result } = await renderHook(() => useMailbox());
  await waitFor(() => expect(result.current.items).toHaveLength(30));
  await act(async () => {
    result.current.loadMore();
    result.current.loadMore();
    await tick(20);
  });
  expect(result.current.items).toHaveLength(60);
  await act(async () => {
    result.current.loadMore();
    await tick(20);
  });
  expect(result.current).toMatchObject({ hasMore: false });
  expect(new Set(result.current.items?.map((i) => i.letter.id)).size).toBe(71);
});

it('drops a further page when the list changed while it was read', async () => {
  const t = await setup(70);
  const { result } = await renderHook(() => useMailbox());
  await waitFor(() => expect(result.current.items).toHaveLength(30));
  const gone = result.current.items![0]!.letter.id;
  const scope = t.runtime.scope();
  const find = scope.find.bind(scope);
  let release = () => undefined as void;
  jest.spyOn(scope, 'find').mockImplementation(async (filters, options) => {
    const page = await find(filters, options);
    if (options?.after) await new Promise<void>((resolve) => (release = resolve));
    return page;
  });
  await act(async () => {
    result.current.loadMore();
    await tick(20);
    await actions.setLetterState(gone, { archived: true });
    await tick(20);
  });
  const shown = () => result.current.items!.map((i) => i.letter.id);
  expect(shown()).not.toContain(gone);
  await act(async () => {
    release();
    await tick(20);
  });
  expect(shown()).not.toContain(gone);
  expect(shown()).toHaveLength(30);
  await act(async () => {
    result.current.loadMore();
    await tick(20);
    release();
    await tick(20);
  });
  expect(new Set(shown()).size).toBe(60);
});

it('has nothing of the previous account after a switch', async () => {
  const t = await setup();
  const { result } = await renderHook(() => ({ list: useMailbox(), letter: useLetter(question.id), session: useSession() }));
  await waitFor(() => expect(result.current.list.items).toHaveLength(1));
  const seen: unknown[] = [];
  await act(async () => {
    const release = t.server.hold('my_status');
    t.auth.signIn({ id: BEN, email: 'ben@example.test' });
    await until(() => t.state().session.userId === BEN);
    await tick(10);
    seen.push(result.current.list.items, result.current.letter);
    release();
    await until(() => t.state().session.state === 'ready');
  });
  expect(seen).toEqual([undefined, undefined]);
  await waitFor(() => expect(result.current.list.items).toEqual([]));
  expect(result.current.letter).toBeNull();
});

it('saves a draft by itself, brings it back, and sending removes it', async () => {
  const t = await setup();
  const id = draftSlot('note');
  const first = await renderHook(() => useDraft(id));
  await waitFor(() => expect(first.result.current.saved).toBeNull());
  first.result.current.save({ kind: 'note', connectionId: 'conn-ben', letterId: null, body: 'Dear', style: {} });
  await first.unmount(); // leaves before the pause is over
  const second = await renderHook(() => ({ draft: useDraft(id), all: useDrafts() }));
  await waitFor(() => expect(second.result.current.draft.saved).toMatchObject({ body: 'Dear' }));
  await act(async () => {
    second.result.current.draft.save({ kind: 'note', connectionId: 'conn-ben', letterId: null, body: 'Dear Ben', style: {} });
    await actions.sendLetter({ kind: 'note', connectionId: 'conn-ben', body: 'Dear Ben', style: STYLE, draftId: id });
    await tick(500); // the pending save must not bring the draft back
  });
  expect(second.result.current.all).toEqual([]);
  expect(t.server.accepted).toHaveLength(1);
});

it('links a guardian only when the person agrees', async () => {
  const t = makeRuntime();
  setAppForTests(t.runtime);
  const offered = { enrollment_id: 'e1', guardian_name: 'Mina', guardian_email_hint: 'mi•••@example.com', display_name: 'Kit' };
  Object.assign(t.server.add(ANA, 'child'), { state: 'consent_required', enrollments: [offered] });
  t.auth.user = { id: ANA, email: 'a@b.co' };
  await t.runtime.start();
  expect(t.state().session).toMatchObject({ state: 'consentRequired', enrollments: [offered] });
  expect(t.server.count('accept_guardian')).toBe(0);
  t.server.failNext('accept_guardian', 'wrong_code');
  expect(await codeOf(actions.acceptGuardian('e1', '000000'))).toBe('wrong_code');
  expect(t.state().session.state).toBe('consentRequired');
  await actions.acceptGuardian('e1', '123 456');
  expect(t.server.calls.findLast((c) => c.name === 'accept_guardian')?.args).toEqual({ p_enrollment_id: 'e1', p_pairing_code: '123456' });
  expect(t.state().session).toMatchObject({ state: 'ready', enrollments: [] });
});

it('sends the pairing code of a child, and none for anyone else', async () => {
  const t = await setup();
  const args = () => t.server.calls.findLast((c) => c.name === 'create_profile')?.args;
  const person = { displayName: 'Kit', avatar: 'fox', birthMonth: '1990-01', termsVersion: 'x' } as const;
  // The stand-in does not know this function; only what was sent matters.
  await codeOf(t.runtime.call((api) => api.createProfile({ ...person, enrollmentId: 'e1', pairingCode: '12 34 56' })));
  expect(args()).toMatchObject({ p_enrollment_id: 'e1', p_pairing_code: '123456' });
  await codeOf(t.runtime.call((api) => api.createProfile(person)));
  expect(args()).not.toHaveProperty('p_pairing_code');
});

it.each([['suspended', 'suspended'], ['consent_required', 'consentRequired']])('lets a guardian who is %s release a child', async (server, state) => {
  const t = makeRuntime();
  setAppForTests(t.runtime);
  const child = { enrollment_id: 'e1', child_id: 'k1', display_name: 'Kit', status: 'consent_revoked', sharing_enabled: false, connections: [], pending: [] } as const;
  Object.assign(t.server.add(ANA), { state: server, children: [child] });
  t.auth.user = ana;
  await t.runtime.start();
  expect(t.state()).toMatchObject({ scope: null, session: { state, children: [{ child_id: 'k1' }] } });
  await actions.childRelease('k1');
  expect(t.server.count('child_release')).toBe(1);
  expect(t.state().session).toMatchObject({ state, children: [] });
});

it('lets a guardian who is now a teen release and delete', async () => {
  const t = makeRuntime();
  setAppForTests(t.runtime);
  t.server.add(ANA, 'teen');
  t.auth.user = ana;
  await t.runtime.start();
  await codeOf(actions.childRelease('k1'));
  await codeOf(actions.childDelete('k1'));
  expect([t.server.count('child_release'), t.server.count('child_delete')]).toEqual([1, 1]);
});

it('asks a young person first when an invitation is from an adult', async () => {
  const t = await setup();
  const replies = [
    { ok: false, request_id: null, other_is_adult: true },
    { ok: true, request_id: 'r1', other_is_adult: true },
    { ok: true, request_id: null, other_is_adult: null },
  ];
  const rpcFor = t.auth.rpcFor.bind(t.auth);
  const sent: unknown[] = [];
  t.auth.rpcFor = (user) => async (name, args) => {
    if (name !== 'redeem_invitation') return rpcFor(user)(name, args);
    sent.push(args);
    return replies.shift();
  };
  expect(await actions.redeemInvitation('abc-23 45')).toEqual({ ok: false, requestId: null, otherIsAdult: true });
  expect(await actions.redeemInvitation('ABC2345', { adultConfirmed: true })).toEqual({ ok: true, requestId: 'r1', otherIsAdult: true });
  expect(await actions.redeemInvitation('ABC2345', { adultConfirmed: false })).toEqual({ ok: true, requestId: null, otherIsAdult: null });
  expect(sent).toEqual([{ p_code: 'ABC2345' }, { p_code: 'ABC2345', p_adult_confirmed: true }, { p_code: 'ABC2345' }]);
});

it('releases a child and reads the family again', async () => {
  const t = await setup();
  const before = t.server.count('sync_account');
  await actions.childRelease('kid');
  expect(t.server.calls.filter((c) => c.name === 'child_release')).toMatchObject([{ user: ANA, args: { p_child_id: 'kid' } }]);
  expect(t.server.count('sync_account')).toBeGreaterThan(before);
});

it('enforces the age answer for codes and profiles', async () => {
  const t = makeRuntime();
  setAppForTests(t.runtime);
  await t.runtime.start();
  expect(await codeOf(actions.requestSignUpCode('a@b.co'))).toBe('age_ineligible');
  expect(await actions.answerAge('2014-05')).toBe('child');
  expect(await actions.answerAge('1990-05')).toBe('child');
  await actions.requestSignUpCode('a@b.co');
  expect(t.auth.requests).toEqual([{ email: 'a@b.co', request: { purpose: 'signUp', ageBand: 'child' } }]);
  expect(await codeOf(actions.createProfile({ displayName: 'A', avatar: 'fox', birthMonth: '1990-05' }))).toBe('guardian_required');
  // The answer is still there after a restart and after signing out.
  await t.runtime.leave();
  const again = t.restart();
  setAppForTests(again);
  await again.start();
  expect(again.store.getState().age.band).toBe('child');
});
