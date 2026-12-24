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
  expect(result.current.archive.items).toEqual([]); // sealed: its words are not found
  expect(result.current.account?.profile.id).toBe(ANA);
  await act(async () => {
    await actions.setLetterState(question.id, { archived: true, opened: true });
    await t.runtime.scope().sync();
  });
  await waitFor(() => expect(result.current.mailbox.items).toEqual([]));
  expect(result.current.letter?.opened_at).not.toBeNull();
  expect(result.current.archive.items).toMatchObject([{ ranges: { body: [[0, 2]] } }]);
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

it('keeps a letter that is opened now in its place until Home is entered again', async () => {
  const t = makeRuntime();
  const opened = { opened_at: '2026-12-09T00:00:00Z' };
  t.server.add(ANA, 'adult', [
    makeLetter({ id: 'new', sent_at: '2026-12-08T00:00:00Z', ...opened }), makeLetter({ id: 's6', sent_at: '2026-12-06T00:00:00Z' }),
    makeLetter({ id: 's4', sent_at: '2026-12-04T00:00:00Z' }), makeLetter({ id: 'old', sent_at: '2026-12-05T00:00:00Z', ...opened }),
  ]);
  t.auth.user = ana;
  setAppForTests(t.runtime);
  await t.runtime.start();
  await t.runtime.scope().sync();
  const { result } = await renderHook(() => useMailbox());
  const ids = () => result.current.items?.map((i) => i.letter.id);
  await waitFor(() => expect(ids()).toEqual(['s6', 's4', 'new', 'old']));
  await act(async () => {
    await actions.setLetterState('s4', { opened: true });
    await t.runtime.scope().sync({ fresh: true });
    await tick(20);
  });
  expect(result.current.items?.[1]).toMatchObject({ top: true, letter: { id: 's4', opened_at: expect.any(String) } });
  expect(ids()).toEqual(['s6', 's4', 'new', 'old']);
  await act(async () => {
    result.current.regroup();
    await tick(20);
  });
  expect(ids()).toEqual(['s6', 'new', 'old', 's4']);
  expect(result.current.items?.map((i) => i.top)).toEqual([true, false, false, false]);
});

it('changes the address without touching what is on the phone', async () => {
  const t = await setup();
  const scope = t.runtime.scope();
  await actions.requestEmailChange('new@example.test');
  expect(t.auth.requests).toEqual([{ email: 'new@example.test', request: 'change' }]);
  const change = { newEmail: 'new@example.test', oldCode: '11111111', newCode: '22222222' };
  expect(await codeOf(actions.confirmEmailChange({ ...change, newCode: '33333333' }))).toBe('wrong_code');
  expect(t.state().session.email).toBe(ana.email);
  expect(await actions.confirmEmailChange(change)).toEqual({ othersSignedOut: true });
  expect(t.state().session).toMatchObject({ state: 'ready', userId: ANA, email: 'new@example.test' });
  expect(t.runtime.scope()).toBe(scope);
  expect(await scope.letter(question.id)).not.toBeNull();
  await actions.requestConfirmationCode();
  expect(t.auth.requests.at(-1)).toMatchObject({ email: 'new@example.test' });
});

it('does not open an account again that was left while its address changed', async () => {
  const t = await setup();
  const confirm = t.auth.confirmEmailChange;
  t.auth.confirmEmailChange = async (change) => {
    const changed = await confirm(change);
    await t.runtime.leave();
    t.auth.signIn({ id: BEN, email: 'ben@example.test' });
    await until(() => t.state().session.state === 'ready', 'Ben is in');
    return changed;
  };
  await actions.confirmEmailChange({ newEmail: 'new@example.test', oldCode: '11111111', newCode: '22222222' });
  expect(t.state().session).toMatchObject({ state: 'ready', userId: BEN });
});

describe('when this version is too old for the server', () => {
  const old = async (minVersion: string | undefined) => {
    const t = await setup();
    t.server.minVersion = minVersion;
    await actions.refreshSession();
    return t;
  };

  it('shows letters, keeps new ones here, and catches up after the server changed its mind', async () => {
    const t = await old('1.10.0');
    expect(t.state().session).toMatchObject({ state: 'ready', updateNeeded: true });
    t.server.calls.length = 0;
    t.server.put(ANA, makeLetter({ id: 'later' }));
    expect(await actions.sendLetter({ kind: 'note', connectionId: 'conn-ben', body: 'Hi', style: STYLE })).toMatchObject({ status: 'waiting' });
    await actions.sync();
    expect(t.server.calls).toEqual([]);
    expect(await t.runtime.scope().letter(question.id)).not.toBeNull();
    t.server.minVersion = '1.4.0';
    t.runtime.setActive(true); // back from the store
    await until(() => t.server.accepted.length === 1 && t.state().sync.error === null, 'sent');
    expect(t.state().session.updateNeeded).toBe(false);
    await until(() => t.server.count('sync_letters') > 0 && !t.state().sync.syncing);
    expect(await t.runtime.scope().letter('later')).not.toBeNull();
  });

  it('still blocks, reports, exports and deletes, but does not connect', async () => {
    const t = await old('2.0.0');
    const { connections: [ben] } = t.state().account!;
    await actions.report({ userId: BEN, letterId: null, reason: 'spam', details: '' });
    await actions.blockUser(ben!.user_id);
    await actions.exportMyData();
    await actions.childDecideRequest('r', false);
    t.server.calls.length = 0;
    const waits = [
      () => actions.requestByNoteId('NOTE-ABCDEF'), () => actions.redeemInvitation('ABC'), () => actions.createInvitation(),
      () => actions.acceptRequest('r'), () => actions.childDecideRequest('r', true), () => actions.childCreateInvitation('k'),
    ];
    for (const wait of waits) expect(await codeOf(wait())).toBe('update_needed');
    expect(t.server.calls).toEqual([]);
    await actions.deleteMyAccount();
    expect(t.state().session.state).toBe('signedOut');
  });

  it('is noticed by an app that is never closed, which asks once an hour', async () => {
    const t = await setup();
    const start = t.deps.now();
    const backAfter = async (minutes: number) => {
      t.deps.now = () => start + minutes * 60_000;
      t.runtime.setActive(false);
      t.runtime.setActive(true);
      await tick(30);
    };
    const asked = () => t.server.count('my_status');
    const before = asked();
    t.server.minVersion = '2.0.0';
    await backAfter(59);
    expect([asked() - before, t.state().session.updateNeeded]).toEqual([0, false]);
    t.server.failNext('my_status', 'offline');
    await backAfter(61);
    expect(t.state().session).toMatchObject({ state: 'ready', updateNeeded: false });
    await backAfter(62); // no answer yet, so again
    expect([asked() - before, t.state().session.updateNeeded]).toEqual([2, true]);
    t.server.minVersion = '0.0.0';
    await backAfter(63);
    await backAfter(64);
    expect([asked() - before, t.state().session.updateNeeded]).toEqual([3, false]);
  });

  it('knows it at the next launch before anything is sent, and forgets it with the new version', async () => {
    const t = await old('2.0.0');
    await actions.sendLetter({ kind: 'note', connectionId: 'conn-ben', body: 'Hi', style: STYLE });
    t.server.calls.length = 0;
    const release = t.server.hold('my_status');
    const again = t.restart();
    await again.start();
    await tick(20);
    expect(again.store.getState().session).toMatchObject({ state: 'ready', updateNeeded: true });
    expect(t.server.calls.map((c) => c.name)).toEqual(['my_status']);
    release();
    await again.refresh();
    t.deps.version = '2.0.0';
    const updated = t.restart();
    await updated.start();
    await until(() => t.server.accepted.length === 1, 'sent');
    expect(updated.store.getState().session.updateNeeded).toBe(false);
  });

  it('says so before there is a profile, and not after signing out', async () => {
    const t = makeRuntime();
    t.server.minVersion = '2.0.0';
    t.auth.user = ana;
    await t.runtime.start();
    expect(t.state().session).toMatchObject({ state: 'needsProfile', updateNeeded: true });
    await t.runtime.leave();
    expect(t.state().session).toMatchObject({ state: 'signedOut', updateNeeded: false });
  });

  it.each([undefined, '', 'latest', '0.0.0', '1.4.0'])('goes on when the server says %s', async (minVersion) => {
    expect((await old(minVersion)).state().session.updateNeeded).toBe(false);
  });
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
