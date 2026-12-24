import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import type { AppClient } from '@/data/client';

import { AgeGate } from '@/data/ageGate';
import { maxAgeOf } from '@/data/ageSignal';
import { SESSION_KEY, codeRequestError, codeVerifyError, createAuth } from '@/data/auth';
import { publicConfigProblems } from '@/data/env';
import { ageSignal } from '@/data/platform/ageRange';
import { databaseFiles } from '@/data/platform/files';
import { practiceAnswer, practiceLetter } from '@/data/practice';
import { ChunkedStore } from '@/data/secureStore';
import { toErrorCode } from '@/data/serverErrors';
import { AppError } from '@/domain/errors';
import { UnreadableDatabaseError, Vault, WipeError } from '@/data/vault';
import { isOlder } from '@/data/version';

import { ANA, BEN, MemoryFiles, MemoryStore, STYLE, codeOf } from './helpers';

const mockNative = { cipher: '4.9.0' as string | null, readable: true, sql: [] as string[], closed: 0 };
jest.mock('expo-sqlite', () => ({
  openDatabaseAsync: async () => ({
    getFirstAsync: async (sql: string) => {
      mockNative.sql.push(sql);
      if (sql === 'PRAGMA cipher_version') return mockNative.cipher && { cipher_version: mockNative.cipher };
      if (!mockNative.readable) throw new Error('Error code 26: file is not a database');
      return { n: 0 };
    },
    execAsync: async (sql: string) => void mockNative.sql.push(sql),
    closeAsync: async () => void mockNative.closed++,
  }),
  deleteDatabaseAsync: async () => {
    throw new Error("Database 'x' not found");
  },
}));

const mockRange = { reply: { lowerBound: null, upperBound: 12 } as object, error: null as Error | null, asked: [] as unknown[] };
jest.mock('expo-age-range', () => ({
  isEligibleForAgeFeaturesAsync: async () => null,
  requestAgeSignalsAccessAsync: async () => null, // iOS
  requestAgeRangeAsync: async (gates: unknown) => {
    mockRange.asked.push(gates);
    if (mockRange.error) throw mockRange.error;
    return mockRange.reply;
  },
}));

describe('age range of the store', () => {
  const band = (maxAge: number | null) => (maxAge === null ? null : maxAge < 13 ? 'child' : maxAge < 18 ? 'teen' : 'adult');
  it.each([
    // The values in Apple's sandbox table and in Google's documentation.
    ['ios', null, 12, 12, 'child'],
    ['ios', 13, 15, 15, 'teen'],
    ['ios', 13, 17, 17, 'teen'],
    ['ios', 16, 17, 17, 'teen'],
    ['ios', 18, null, null, null],
    ['android', 0, 12, 12, 'child'],
    ['android', 13, 15, 15, 'teen'],
    ['android', 16, 17, 17, 'teen'],
    ['android', 18, null, null, null],
    // The other reading of Apple's page: the bound is the gate the person is still below.
    ['ios', null, 13, 12, 'child'],
    ['ios', 13, 18, 17, 'teen'],
    // 13-year-olds in ranges of other regions or of the Play Console.
    ['ios', 12, 13, 13, 'teen'],
    ['android', 0, 13, 13, 'teen'],
    ['android', 11, 13, 13, 'teen'],
    ['ios', null, null, null, null],
    // A bound the native side leaves out must not read as "has a lower bound".
    ['ios', undefined, 13, 12, 'child'],
    ['ios', undefined, undefined, null, null],
  ] as const)('%s %s to %s means at most %s', (os, lower, upper, maxAge, expected) => {
    expect(maxAgeOf(os, lower, upper)).toBe(maxAge);
    expect(band(maxAgeOf(os, lower, upper))).toBe(expected);
  });
  it('asks for 13 and 18 and passes the bound through that rule', async () => {
    mockRange.reply = { lowerBound: null, upperBound: 13 };
    expect(await ageSignal.read()).toEqual({ shared: true, maxAge: 12 });
    expect(mockRange.asked).toEqual([{ threshold1: 13, threshold2: 18 }]);
  });
  it('treats only a refusal as a refusal', async () => {
    mockRange.error = Object.assign(new Error('declined'), { code: 'ERR_AGE_RANGE_USER_DECLINED' });
    expect(await ageSignal.read()).toEqual({ shared: false, maxAge: null });
    mockRange.error = Object.assign(new Error('no iCloud'), { code: 'ERR_AGE_RANGE_NOT_AVAILABLE' });
    await expect(ageSignal.read()).rejects.toThrow('no iCloud');
  });
});

describe('encrypted database on a phone', () => {
  beforeEach(() => Object.assign(mockNative, { cipher: '4.9.0', readable: true, sql: [], closed: 0 }));

  it('sets the key before anything touches the file', async () => {
    await databaseFiles.open('a.db', 'ab'.repeat(32));
    expect(mockNative.sql.slice(0, 3)).toEqual([
      'PRAGMA cipher_version', `PRAGMA key = "x'${'ab'.repeat(32)}'"`, 'SELECT count(*) FROM sqlite_master',
    ]);
  });
  it('refuses to open without SQLCipher', async () => {
    mockNative.cipher = null;
    await expect(databaseFiles.open('a.db', 'ab'.repeat(32))).rejects.toThrow('SQLCipher is missing');
    expect(mockNative.sql).toEqual(['PRAGMA cipher_version']);
    expect(mockNative.closed).toBe(1);
  });
  it('recognises a wrong key and accepts that a file is already gone', async () => {
    mockNative.readable = false;
    await expect(databaseFiles.open('a.db', 'ab'.repeat(32))).rejects.toBeInstanceOf(UnreadableDatabaseError);
    await expect(databaseFiles.remove('a.db')).resolves.toBeUndefined();
  });
  it.each(['keychain', 'files', 'notifications', 'ageRange', 'device'])('the browser version of %s refuses to load in it', (name) => {
    expect(() => jest.requireActual(`@/data/platform/${name}.web`)).toThrow('cannot be used in a native build');
  });
});

describe('vault', () => {
  const make = () => {
    const [keys, files] = [new MemoryStore(), new MemoryFiles()];
    let n = 0;
    return { keys, files, vault: new Vault(keys, files, () => String(++n).padStart(64, '0')) };
  };
  it('gives every account its own file and key', async () => {
    const { files, vault } = make();
    await vault.open(ANA);
    await vault.open(BEN);
    expect(new Set([...files.files.values()].map((f) => f.key)).size).toBe(2);
    await vault.wipeAllExcept(BEN);
    expect([...files.files.keys()]).toEqual([`note-${BEN}.db`]);
    expect([await vault.has(ANA), await vault.has(BEN)]).toEqual([false, true]);
  });
  it('tries every key and file although some fail, then reports, and finishes later', async () => {
    const { keys, files, vault } = make();
    await vault.open(ANA);
    await vault.open(BEN);
    const [removeKey, removeFile] = [keys.remove.bind(keys), files.remove.bind(files)];
    keys.remove = async (key) => {
      if (key === `thenote.dbkey.${ANA}`) throw new Error('keychain');
      return removeKey(key);
    };
    files.remove = async (name) => {
      if (name === `note-${BEN}.db`) throw new Error('busy');
      return removeFile(name);
    };
    const failure = await vault.wipeAllExcept(null).catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(WipeError);
    expect(failure).toMatchObject({ failures: 2 });
    expect([...files.files.keys()]).toEqual([`note-${BEN}.db`]); // Ana's file went although her key did not
    expect([...keys.values.keys()].filter((k) => k.includes('dbkey'))).toEqual([`thenote.dbkey.${ANA}`]);
    Object.assign(keys, { remove: removeKey });
    Object.assign(files, { remove: removeFile });
    await new Vault(keys, files, () => '9'.repeat(64)).wipeAllExcept(null);
    expect([files.files.size, keys.values.size]).toEqual([0, 0]);
  });
  it('never opens data whose wipe began, even when neither key nor file could be deleted', async () => {
    const { keys, files, vault } = make();
    await (await vault.open(ANA)).run(`INSERT INTO removed (id) VALUES ('x')`);
    const removeKey = keys.remove.bind(keys);
    keys.remove = async () => {
      throw new Error('keychain');
    };
    files.failRemove = true;
    await expect(vault.wipe(ANA)).rejects.toBeInstanceOf(WipeError);
    const next = new Vault(keys, files, () => '9'.repeat(64));
    expect(await next.has(ANA)).toBe(false);
    await expect(next.open(ANA)).rejects.toBeInstanceOf(WipeError);
    Object.assign(keys, { remove: removeKey });
    files.failRemove = false;
    await next.wipeAllExcept(ANA); // signed in again as the same person: the old data still goes
    expect(files.files.size).toBe(0);
    expect(await (await next.open(ANA)).all('SELECT * FROM removed')).toEqual([]);
    expect(await next.has(ANA)).toBe(true);
  });
  it('starts fresh when the key was lost or does not fit', async () => {
    const { keys, vault } = make();
    await (await vault.open(ANA)).run(`INSERT INTO removed (id) VALUES ('x')`);
    keys.values.delete(`thenote.dbkey.${ANA}`);
    expect(await (await vault.open(ANA)).all('SELECT * FROM removed')).toEqual([]);
    keys.values.set(`thenote.dbkey.${ANA}`, 'f'.repeat(64));
    expect(await (await vault.open(ANA)).all('SELECT * FROM removed')).toEqual([]);
  });
});

describe('long values in secure storage', () => {
  const bytes = (store: MemoryStore) => [...store.values.values()].map((v) => new TextEncoder().encode(v).length);

  it.each([
    ['short', 'x'],
    ['empty', ''],
    ['long', 'a1'.repeat(4_000)],
    ['emoji on every boundary', 'x' + '👩‍🚀é'.repeat(900)],
    ['exactly one part', 'a'.repeat(1_800)],
  ])('%s', async (_, value) => {
    const memory = new MemoryStore();
    const store = new ChunkedStore(memory);
    await store.set('k', value);
    expect(await new ChunkedStore(memory).get('k')).toBe(value);
    expect(Math.max(...bytes(memory))).toBeLessThanOrEqual(2_048);
    for (const part of memory.values.values()) expect(part.isWellFormed()).toBe(true);
    await store.remove('k');
    expect(memory.values.size).toBe(0);
  });

  it('holds either the old or the new value wherever it is interrupted', async () => {
    const [before, after] = ['old'.repeat(1_500), 'new!'.repeat(1_100)];
    const outcomes = new Set<string>();
    for (let stopAt = 1; stopAt < 20; stopAt++) {
      const memory = new MemoryStore();
      await new ChunkedStore(memory).set('k', before);
      let writes = 0;
      memory.beforeWrite = () => {
        if (++writes >= stopAt) throw new Error('killed');
      };
      await new ChunkedStore(memory).set('k', after).catch(() => undefined);
      memory.beforeWrite = () => undefined;
      const value = await new ChunkedStore(memory).get('k');
      expect([before, after]).toContain(value);
      outcomes.add(value!);
      await new ChunkedStore(memory).set('k', 'next');
      expect(await new ChunkedStore(memory).get('k')).toBe('next');
    }
    expect(outcomes.size).toBe(2);
  });

  it('answers null for a damaged value', async () => {
    const memory = new MemoryStore();
    await new ChunkedStore(memory).set('k', 'a'.repeat(5_000));
    memory.values.delete('k.a.1');
    expect(await new ChunkedStore(memory).get('k')).toBeNull();
  });
});

describe('signing in with a code', () => {
  const setup = (otpError: object | null = null, reviewEmail = '', captcha?: () => Promise<string>) => {
    const auth = {
      signInWithOtp: jest.fn(async () => ({ data: {}, error: otpError })),
      verifyOtp: jest.fn(async () => ({ data: { user: { id: ANA, email: 'a@b.co' } }, error: null })),
      signInWithPassword: jest.fn(async () => ({ data: { user: { id: BEN, email: 'review@b.co' } }, error: null })),
      getSession: jest.fn(async (): Promise<object> => ({ data: { session: null }, error: { name: 'AuthRetryableFetchError', status: 0 } })),
    };
    const storage = new MemoryStore();
    const rpc = jest.fn();
    return { auth, storage, rpc, port: createAuth({ auth, rpc } as unknown as AppClient, storage, { reviewEmail, captcha }) };
  };

  it('never says whether an address has an account', async () => {
    const outcomes = await Promise.all(
      [null, { status: 422, code: 'otp_disabled' }, { status: 403, code: 'hook_error' }, { status: 400 },
        { status: 429, code: 'over_email_send_rate_limit' }].map((error) =>
        codeOf(setup(error).port.requestCode('a@b.co', { purpose: 'signIn' }))),
    );
    expect(new Set(outcomes)).toEqual(new Set(['ok']));
    const verify = [400, 401, 403, 404, 422].map((status) => codeVerifyError({ status }));
    expect(new Set(verify)).toEqual(new Set(['wrong_code']));
  });
  it('still reports what has nothing to do with the address', () => {
    expect(codeRequestError({ status: 0 })).toBe('offline');
    expect(codeRequestError({ status: 429, code: 'over_request_rate_limit' })).toBe('rate_limited');
    expect(codeRequestError({ status: 400, code: 'validation_failed' })).toBe('invalid_input');
    expect(codeRequestError({ status: 500 })).toBe('unknown');
  });
  it('creates accounts only when signing up, with the age band', async () => {
    const { auth, port } = setup();
    await port.requestCode(' A@B.co ', { purpose: 'signIn' });
    await port.requestCode('a@b.co', { purpose: 'signUp', ageBand: 'child' });
    expect(auth.signInWithOtp.mock.calls).toEqual([
      [{ email: 'a@b.co', options: { shouldCreateUser: false } }],
      [{ email: 'a@b.co', options: { shouldCreateUser: true, data: { age_band: 'child' } } }],
    ]);
  });
  it('uses a password for the reviewers’ address only', async () => {
    const { auth, port } = setup(null, 'Review@b.co');
    await port.requestCode('review@b.co', { purpose: 'signIn' });
    expect(auth.signInWithOtp).not.toHaveBeenCalled();
    await port.verifyCode('review@b.co', 'long password');
    expect(auth.signInWithPassword).toHaveBeenCalledWith({ email: 'review@b.co', password: 'long password', options: {} });
    await port.verifyCode('a@b.co', '1234 5678');
    expect(auth.verifyOtp).toHaveBeenCalledWith({ email: 'a@b.co', token: '12345678', type: 'email' });
    for (const short of ['123 456', '123456789', '1234567a']) expect(await codeOf(port.verifyCode('a@b.co', short))).toBe('wrong_code');
    expect(auth.verifyOtp).toHaveBeenCalledTimes(1);
    expect(await codeOf(port.verifyCode('a@b.co', 'long password'))).toBe('wrong_code');
    const off = setup();
    expect(await codeOf(off.port.verifyCode('', 'password'))).toBe('wrong_code');
    expect(off.auth.signInWithPassword).not.toHaveBeenCalled();
  });
  it('gets a new check for every code and password request', async () => {
    let n = 0;
    const { auth, port } = setup(null, 'review@b.co', async () => `token${++n}`);
    await port.requestCode('a@b.co', { purpose: 'signIn' });
    await port.requestCode('a@b.co', { purpose: 'signUp', ageBand: 'teen' });
    await port.requestCode('review@b.co', { purpose: 'signIn' });
    await port.verifyCode('review@b.co', 'long password');
    expect(auth.signInWithOtp.mock.calls).toEqual([
      [{ email: 'a@b.co', options: { shouldCreateUser: false, captchaToken: 'token1' } }],
      [{ email: 'a@b.co', options: { shouldCreateUser: true, data: { age_band: 'teen' }, captchaToken: 'token2' } }],
    ]);
    expect(auth.signInWithPassword).toHaveBeenCalledWith({ email: 'review@b.co', password: 'long password', options: { captchaToken: 'token3' } });
  });
  it('never reports a failed or refused check as "code sent"', async () => {
    const failed = setup(null, 'review@b.co', async () => Promise.reject(new AppError('check_failed')));
    expect(await codeOf(failed.port.requestCode('a@b.co', { purpose: 'signIn' }))).toBe('check_failed');
    expect(await codeOf(failed.port.verifyCode('review@b.co', 'long password'))).toBe('check_failed');
    expect(failed.auth.signInWithOtp).not.toHaveBeenCalled();
    expect(failed.auth.signInWithPassword).not.toHaveBeenCalled();
    // Also when this build has no site key but the server asks for a check.
    const refused = { status: 400, code: 'captcha_failed' };
    expect(await codeOf(setup(refused).port.requestCode('a@b.co', { purpose: 'signIn' }))).toBe('check_failed');
    expect(codeVerifyError(refused)).toBe('check_failed');
  });
  it('stays signed in when a token cannot be renewed offline', async () => {
    const { port, storage } = setup();
    storage.values.set(SESSION_KEY, JSON.stringify({ user: { id: ANA, email: 'a@b.co' } }));
    expect(await port.current()).toEqual({ id: ANA, email: 'a@b.co' });
    expect(await codeOf(port.rpcFor(ANA)('my_status'))).toBe('offline');
  });
  describe('a sign-out', () => {
    const session = (id: string) => JSON.stringify({ user: { id, email: 'a@b.co' } });
    const signedIn = () => {
      const t = setup();
      t.storage.values.set(SESSION_KEY, session(ANA));
      return { ...t, signOut: Object.assign(t.auth, { signOut: jest.fn(async () => ({ error: null })) }).signOut };
    };
    it('counts from its first moment, also after the app was ended in the middle', async () => {
      const { port, storage, auth } = signedIn();
      await port.markLeaving(ANA);
      expect(await port.current()).toBeNull();
      const next = createAuth({ auth } as unknown as AppClient, storage);
      expect(await next.current()).toBeNull();
      await next.signOut();
      expect([...storage.values.keys()]).toEqual([]);
    });
    it('also ends a session whose token was renewed at that moment', async () => {
      const { port, storage, signOut } = signedIn();
      await port.markLeaving(ANA);
      signOut.mockImplementation(async () => {
        storage.values.set(SESSION_KEY, session(ANA) + ' ');
        return { error: null };
      });
      await port.signOut();
      expect([...storage.values.keys()]).toEqual([]);
    });
    it('stays marked when the session could not be deleted', async () => {
      const { port, storage } = signedIn();
      await port.markLeaving(ANA);
      const remove = storage.remove;
      storage.remove = async () => { throw new Error('keychain locked'); };
      await port.signOut().catch(() => undefined);
      storage.remove = remove;
      expect(storage.values.has(SESSION_KEY)).toBe(true);
      expect(await port.current()).toBeNull();
    });
    it.each([['somebody else', BEN], ['the same person', ANA]])('does not touch %s signing in while it goes on', async (_, id) => {
      const { port, storage, auth, signOut } = signedIn();
      await port.markLeaving(ANA);
      let answer = () => {};
      signOut.mockImplementation(async () => {
        storage.values.delete(SESSION_KEY);
        await new Promise<void>((done) => { answer = done; });
        return { error: null };
      });
      const leaving = port.signOut();
      await new Promise((done) => setTimeout(done, 5));
      auth.verifyOtp.mockImplementation(async () => {
        storage.values.set(SESSION_KEY, session(id) + ' ');
        return { data: { user: { id, email: 'a@b.co' } }, error: null };
      });
      await port.verifyCode('a@b.co', '12345678');
      expect((await port.current())?.id).toBe(id);
      answer();
      await leaving;
      expect((await port.current())?.id).toBe(id);
    });
  });
  it('never calls the server for one account with the session of another', async () => {
    const { auth, port, rpc } = setup();
    auth.getSession.mockResolvedValue({ data: { session: { user: { id: BEN }, access_token: 't' } }, error: null });
    expect(await codeOf(port.rpcFor(ANA)('sync_account'))).toBe('not_signed_in');
    expect(rpc).not.toHaveBeenCalled();
  });
});

describe('changing the address', () => {
  const [OLD, NEW] = ['11111111', '22222222'];
  const refused = { status: 403, code: 'otp_expired' };
  /** Takes each right code once, and changes the address when it has both. */
  const setup = (failWith: Record<string, object[]> = {}) => {
    const open = new Set([`a@b.co ${OLD}`, `new@b.co ${NEW}`]);
    const server = { email: 'a@b.co' };
    const session = () => ({ access_token: 't', user: { id: ANA, email: server.email } });
    const storage = new MemoryStore();
    const save = () => void storage.values.set(SESSION_KEY, JSON.stringify(session()));
    save();
    const auth = {
      updateUser: jest.fn(async () => ({ data: {}, error: failWith.update?.shift() ?? null })),
      getSession: jest.fn(async () => ({ data: { session: session() }, error: null })),
      verifyOtp: jest.fn(async ({ email, token }: { email: string; token: string }) => {
        const no = (error: object) => ({ data: { user: null, session: null }, error });
        const early = failWith[token]?.shift();
        if (early) return no(early);
        if (!open.delete(`${email} ${token}`)) return no(refused);
        if (open.size === 0) server.email = 'new@b.co';
        const late = failWith[`after ${token}`]?.shift();
        if (late) return no(late);
        if (open.size > 0) return { data: { user: { msg: 'the other one, please' }, session: null }, error: null };
        save();
        return { data: { user: session().user, session: session() }, error: null };
      }),
      refreshSession: jest.fn(async () => {
        save();
        return { data: { session: session() }, error: null };
      }),
      signOut: jest.fn(async () => ({ error: failWith.signOut?.shift() ?? null })),
    };
    const port = createAuth({ auth } as unknown as AppClient, storage);
    const confirm = (oldCode: string, newCode: string) => port.confirmEmailChange({ newEmail: ' New@b.co', oldCode, newCode });
    return { auth, port, confirm, server };
  };

  const changed = { user: { id: ANA, email: 'new@b.co' }, othersSignedOut: true };

  it('needs both codes, and then signs out every other device', async () => {
    const { auth, port, confirm } = setup();
    await port.requestEmailChange(' New@b.co ');
    expect(auth.updateUser).toHaveBeenCalledWith({ email: 'new@b.co' });
    expect(await confirm('1111 1111', NEW)).toEqual(changed);
    expect(auth.signOut.mock.calls).toEqual([[{ scope: 'others' }]]);
  });
  it('tries again to sign the others out, and says when it could not; the change counts', async () => {
    const once = setup({ signOut: [{ status: 0 }] });
    expect(await once.confirm(OLD, NEW)).toEqual(changed);
    const { confirm, auth } = setup({ signOut: [{ status: 0 }, { status: 500 }] });
    expect(await confirm(OLD, NEW)).toEqual({ ...changed, othersSignedOut: false });
    expect(auth.signOut).toHaveBeenCalledTimes(2);
    expect(await confirm(OLD, NEW)).toEqual(changed); // asked once more, it finishes what was left
  });
  it.each([['old', '99999999', NEW], ['new', OLD, '99999999']])('goes on after a wrong %s code without new mails', async (_, first, second) => {
    const { confirm, auth, server } = setup();
    expect(await codeOf(confirm(first, second))).toBe('wrong_code');
    expect([server.email, auth.signOut.mock.calls.length]).toEqual(['a@b.co', 0]);
    expect(await confirm(OLD, NEW)).toEqual(changed);
  });
  it('does not take a code for right because an earlier one was', async () => {
    const { confirm, server } = setup();
    expect(await codeOf(confirm(OLD, '99999999'))).toBe('wrong_code');
    expect(await codeOf(confirm('99999999', '88888888'))).toBe('wrong_code');
    expect(server.email).toBe('a@b.co');
  });
  it.each([OLD, NEW])('finishes when the answer to %s got lost', async (code) => {
    const { confirm } = setup({ [`after ${code}`]: [{ status: 0 }] });
    const first = await codeOf(confirm(OLD, NEW));
    expect(first).toBe(code === OLD ? 'ok' : 'offline');
    expect(await confirm(OLD, NEW)).toEqual(changed);
  });
  it('says what went wrong rather than "wrong code"', async () => {
    expect(await codeOf(setup({ [OLD]: [{ status: 0 }], [NEW]: [{ status: 0 }] }).confirm(OLD, NEW))).toBe('offline');
    expect(await codeOf(setup({ [NEW]: [{ status: 429 }] }).confirm('99999999', NEW))).toBe('rate_limited');
    const { auth, confirm } = setup();
    expect(await codeOf(confirm('123456', NEW))).toBe('wrong_code');
    expect(auth.verifyOtp).not.toHaveBeenCalled(); // no code is used up by a typing mistake
  });
  it('keeps quiet about a taken address, and only about that', async () => {
    const asked = (error: object) => codeOf(setup({ update: [error] }).port.requestEmailChange('new@b.co'));
    expect(await asked({ status: 422, code: 'email_exists' })).toBe('ok');
    expect(await asked({ status: 0 })).toBe('offline');
    expect(await asked({ status: 429, code: 'over_email_send_rate_limit' })).toBe('rate_limited');
    expect(await asked({ status: 400, code: 'validation_failed' })).toBe('invalid_input');
    expect(await asked({ status: 400, name: 'AuthSessionMissingError' })).toBe('not_signed_in');
    expect(await asked({ status: 422, code: 'something_else' })).toBe('unknown');
    expect(await codeOf(setup().port.requestEmailChange('nobody'))).toBe('invalid_input');
  });
});

describe('calls the database undid', () => {
  const undone = { data: null, status: 500, error: { code: '40P01', message: 'deadlock detected' } };
  /** The replies come in this order; the last one again and again. */
  const setup = (...answers: object[]) => {
    const waits: number[] = [];
    const real = setTimeout;
    jest.spyOn(globalThis, 'setTimeout').mockImplementation(((task: () => void, ms: number) => real(task, (waits.push(ms), 0))) as typeof setTimeout);
    const send = jest.fn(async (_token: string) => answers.length > 1 ? answers.shift() : answers[0]);
    const rpc = jest.fn((_name: string, _args?: object) => ({ setHeader: (_: string, token: string) => send(token) }));
    const auth = { getSession: jest.fn(async () => ({ data: { session: { access_token: 't', user: { id: ANA } } }, error: null })) };
    return { rpc, waits, call: createAuth({ auth, rpc } as unknown as AppClient, new MemoryStore()).rpcFor(ANA) };
  };
  afterEach(() => jest.restoreAllMocks());

  it('makes the same call again, after a short random pause', async () => {
    const { rpc, waits, call } = setup(undone, undone, { data: 'done', error: null });
    expect(await call('send_letter', { p_id: 1 })).toBe('done');
    expect(rpc.mock.calls).toEqual(Array.from({ length: 3 }, () => ['send_letter', { p_id: 1 }]));
    expect(waits).toHaveLength(2);
    for (const ms of waits) expect(ms >= 50 && ms <= 250).toBe(true);
    expect(waits[0]).not.toBe(waits[1]);
  });
  it('stops after two repeats', async () => {
    const { rpc, call } = setup(undone);
    expect(await codeOf(call('send_letter'))).toBe('unknown');
    expect(rpc).toHaveBeenCalledTimes(3);
  });
  it.each([
    [{ status: 500, error: { code: '40001', message: 'x' } }, 'unknown'], [{ status: 500, error: { code: 'XX000', message: '40P01' } }, 'unknown'],
    [{ status: 0, error: { code: '', message: 'x' } }, 'offline'], [{ status: 429, error: { message: 'x' } }, 'rate_limited'],
    [{ status: 400, error: { code: 'P0001', message: 'not_connected' } }, 'not_connected'],
  ])('repeats nothing else: %j', async (reply, code) => {
    const { rpc, call } = setup(reply);
    expect(await codeOf(call('send_letter'))).toBe(code);
    expect(rpc).toHaveBeenCalledTimes(1);
  });
});

describe('coming back without the old mailbox', () => {
  const CODE = 'ABCDEFGHJKMNPQRSTVWXYZ23';
  const recovery = { recoveryCode: CODE, newEmail: ' New@b.co ', mailedCode: '1234 5678' };
  const failed = (message: string, status = 400) => ({ data: null, status, error: { code: 'P0001', message } });
  beforeEach(() => {
    const real = setTimeout;
    jest.spyOn(globalThis, 'setTimeout').mockImplementation(((task: () => void) => real(task, 0)) as typeof setTimeout);
  });
  /** What each kind of request fails with, in order; after that everything works. */
  const setup = ({ otp = [], verify = [], finish = [] }: Partial<Record<'otp' | 'verify' | 'finish', object[]>> = {}) => {
    const auth = { signInWithOtp: jest.fn(async (_: object) => ({ error: otp.shift() ?? null })), verifyOtp: jest.fn(), signOut: jest.fn() };
    const own = {
      auth: { verifyOtp: jest.fn(async (_: object) => ({ data: {}, error: verify.shift() ?? null })), signOut: jest.fn(async (_: object) => ({ error: null })) },
      rpc: jest.fn(async (_name: string, _args: object) => finish.shift() ?? { data: { ok: true }, status: 200, error: null }),
    };
    const temporary = jest.fn(() => own);
    const storage = new MemoryStore();
    return { auth, own, temporary, storage, port: createAuth({ auth, temporary } as unknown as AppClient, storage) };
  };
  afterEach(() => jest.restoreAllMocks());

  it('sends the code once, and says the same whatever the server thinks of it', async () => {
    const refusals = [null, { status: 403, code: 'hook_error' }, { status: 429, code: 'over_email_send_rate_limit' }];
    for (const refusal of refusals) {
      const { auth, port } = setup({ otp: refusal ? [refusal] : [] });
      expect(await codeOf(port.requestRecovery('abcd-efgh jkmn-pqrs tvwx-yz23', 'New@b.co '))).toBe('ok');
      expect(auth.signInWithOtp.mock.calls).toEqual([[{ email: 'new@b.co', options: { shouldCreateUser: true, data: { recovery_code: CODE } } }]]);
    }
    expect(await codeOf(setup({ otp: [{ status: 0 }] }).port.requestRecovery(CODE, 'new@b.co'))).toBe('offline');
  });
  it('sends nothing that cannot be a code or an address', async () => {
    const { auth, port } = setup();
    for (const typed of ['', CODE.slice(1), `${CODE}2`, CODE.replace('A', '0')]) expect(await codeOf(port.requestRecovery(typed, 'new@b.co'))).toBe('invalid_code');
    expect(await codeOf(port.requestRecovery(CODE, 'nobody'))).toBe('invalid_input');
    expect(auth.signInWithOtp).not.toHaveBeenCalled();
  });
  it('proves the new address without signing the app in, moves the account and asks for the sign-in code', async () => {
    const { auth, own, port, storage } = setup();
    expect(await port.finishRecovery(recovery)).toEqual({ moved: true, codeSent: true });
    expect(own.auth.verifyOtp).toHaveBeenCalledWith({ email: 'new@b.co', token: '12345678', type: 'email' });
    expect(own.rpc.mock.calls).toEqual([['finish_recovery', { p_code: CODE }]]);
    expect(auth.signInWithOtp.mock.calls).toEqual([[{ email: 'new@b.co', options: { shouldCreateUser: false } }]]);
    expect([auth.verifyOtp.mock.calls.length, storage.values.size]).toEqual([0, 0]);
  });
  it('is done even if the sign-in code could not be asked for', async () => {
    expect(await setup({ otp: [{ status: 0 }] }).port.finishRecovery(recovery)).toEqual({ moved: true, codeSent: false });
  });
  it('lets a mistyped mailed code be typed again', async () => {
    const { own, port } = setup({ verify: [{ status: 403, code: 'otp_expired' }] });
    expect(await codeOf(port.finishRecovery(recovery))).toBe('wrong_code');
    expect(await codeOf(port.finishRecovery({ ...recovery, mailedCode: '123' }))).toBe('wrong_code');
    expect(own.rpc).not.toHaveBeenCalled();
    expect(await port.finishRecovery(recovery)).toEqual({ moved: true, codeSent: true });
  });
  const lost = { data: null, status: 0, error: { code: '', message: 'x' } };
  it('goes on after a lost answer', async () => {
    const { own, port } = setup({ finish: [lost] });
    expect(await codeOf(port.finishRecovery(recovery))).toBe('offline');
    expect(await port.finishRecovery(recovery)).toEqual({ moved: true, codeSent: true });
    expect(own.auth.verifyOtp).toHaveBeenCalledTimes(1); // the mailed code works only once
  });
  it('claims nothing when the sign-up is gone after a lost answer: a refusal removes it as well', async () => {
    const { auth, port, temporary } = setup({ finish: [lost, failed('not_signed_in')] });
    expect(await codeOf(port.finishRecovery(recovery))).toBe('offline');
    expect(await port.finishRecovery(recovery)).toEqual({ moved: 'unknown' });
    expect(auth.signInWithOtp).not.toHaveBeenCalled();
    await port.finishRecovery(recovery);
    expect(temporary).toHaveBeenCalledTimes(2);
    // Without a lost answer it is a plain refusal, and a refusal that did arrive is passed on.
    expect(await codeOf(setup({ finish: [failed('not_signed_in')] }).port.finishRecovery(recovery))).toBe('not_signed_in');
    const refused = setup({ finish: [lost, failed('suspended')] }).port;
    expect([await codeOf(refused.finishRecovery(recovery)), await codeOf(refused.finishRecovery(recovery))]).toEqual(['offline', 'suspended']);
  });
  it.each(['invalid_code', 'profile_exists', 'not_allowed', 'suspended', 'reauth_required'])('after %s nothing of the attempt is left', async (code) => {
    const { auth, own, port, temporary } = setup({ finish: [failed(code)] });
    expect(await codeOf(port.finishRecovery(recovery))).toBe(code);
    expect(own.auth.signOut).toHaveBeenCalledWith({ scope: 'local' });
    expect(auth.signInWithOtp).not.toHaveBeenCalled();
    await port.finishRecovery(recovery);
    expect(temporary).toHaveBeenCalledTimes(2);
  });
  it('makes the call again when the database undid it', async () => {
    const { own, port } = setup({ finish: [{ data: null, status: 500, error: { code: '40P01', message: 'x' } }] });
    expect(await port.finishRecovery(recovery)).toEqual({ moved: true, codeSent: true });
    expect(own.rpc).toHaveBeenCalledTimes(2);
  });
});

describe('versions', () => {
  it.each([
    ['1.9.0', '1.10.0', true], ['1.10.0', '1.9.0', false], ['1.2.3', '1.2.3', false], ['1.2.3', '2.0.0', true], ['2.0.0', '1.9.9', false],
    ['0.1.0', '0.0.0', false], ['1.2.3', '1.2.4', true],
    // Unclear: never lock anybody out.
    ['1.2.3', undefined, false], ['1.2.3', 'latest', false], ['', '9.9.9', false], [null, '9.9.9', false], ['1.2', '9.9.9', false],
  ])('%s with a minimum of %s: update %s', (own, minimum, expected) => {
    expect(isOlder(own, minimum)).toBe(expected);
  });
});

describe('age question', () => {
  const at = (iso: string) => () => Date.parse(iso);
  it('keeps the first answer under 13 until that birthday', async () => {
    const store = new MemoryStore();
    const gate = new AgeGate(store, at('2026-12-23T12:00:00Z'));
    expect(await gate.answer('2015-03')).toBe('too_young');
    expect(await gate.answer('1990-01')).toBe('too_young');
    expect(await new AgeGate(store, at('2027-03-31T00:00:00Z')).answer('1990-01')).toBe('too_young');
    expect(await new AgeGate(store, at('2027-04-01T00:00:00Z')).answer('2015-03')).toBe('child');
    expect(await new AgeGate(store, at('2028-03-31T00:00:00Z')).answer('1990-01')).toBe('child');
    expect(await new AgeGate(store, at('2028-04-01T00:00:00Z')).answer('2015-03')).toBe('teen');
  });
  it('stores nothing for older people or impossible months', async () => {
    const store = new MemoryStore();
    const gate = new AgeGate(store, at('2026-12-23T12:00:00Z'));
    expect([await gate.answer('2010-01'), await gate.answer('1990-01'), await gate.answer('2015-13')]).toEqual(['teen', 'adult', null]);
    expect(store.values.size).toBe(0);
  });
});

describe('public values', () => {
  const good = {
    EXPO_PUBLIC_SUPABASE_URL: 'https://abc.supabase.co', EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_x',
    EXPO_PUBLIC_SUPPORT_EMAIL: 'help@thenote.app', EXPO_PUBLIC_SITE_URL: 'https://thenote.app/',
    EXPO_PUBLIC_CAPTCHA_SITE_KEY: '0x4AAAAAAADnPIDROrmt1Wwj',
  };
  const jwt = (role: string) => `h.${btoa(JSON.stringify({ role }))}.s`;
  it('accepts real ones, and local ones only in development', () => {
    expect(publicConfigProblems(good, true)).toEqual([]);
    expect(publicConfigProblems({ ...good, EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: jwt('anon') }, true)).toEqual([]);
    const local = { EXPO_PUBLIC_SUPABASE_URL: 'http://127.0.0.1:55321', EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_x' };
    expect(publicConfigProblems(local, false)).toEqual([]);
    expect(publicConfigProblems(local, true)).toHaveLength(4);
    const tested = { ...local, EXPO_PUBLIC_CAPTCHA_SITE_KEY: '1x00000000000000000000AA' };
    expect(publicConfigProblems({ ...tested, EXPO_PUBLIC_SITE_URL: 'http://localhost' }, false)).toEqual([]);
    expect(publicConfigProblems(tested, false)).toHaveLength(1); // the check needs the site's address
  });
  it.each([
    { EXPO_PUBLIC_SUPABASE_URL: undefined },
    { EXPO_PUBLIC_SUPABASE_URL: 'http://abc.supabase.co' },
    { EXPO_PUBLIC_SUPABASE_URL: 'https://localhost:55321' },
    { EXPO_PUBLIC_SUPABASE_URL: 'https://192.168.1.4' },
    { EXPO_PUBLIC_SUPABASE_URL: 'https://10.0.2.2' },
    { EXPO_PUBLIC_SUPABASE_URL: 'https://[::1]:1' },
    { EXPO_PUBLIC_SUPABASE_URL: 'https://user@abc.supabase.co' },
    { EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: '' },
    { EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'sb_secret_x' },
    { EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: jwt('service_role') },
    { EXPO_PUBLIC_SUPPORT_EMAIL: '' },
    { EXPO_PUBLIC_SUPPORT_EMAIL: 'support@example.com' },
    { EXPO_PUBLIC_SITE_URL: undefined },
    { EXPO_PUBLIC_SITE_URL: 'https://thenote.example' },
    { EXPO_PUBLIC_CAPTCHA_SITE_KEY: undefined },
    { EXPO_PUBLIC_CAPTCHA_SITE_KEY: '1x00000000000000000000AA' },
    { EXPO_PUBLIC_CAPTCHA_SITE_KEY: '0x0000000000000000000000000000000AA' },
  ])('refuses %j for production', (change) => {
    expect(publicConfigProblems({ ...good, ...change }, true)).toHaveLength(1);
  });
});

describe('practice', () => {
  it('makes letters in memory only', () => {
    const letter = practiceLetter('question', ' Hi? ', STYLE);
    expect(letter).toMatchObject({ body: 'Hi?', other_id: 'practice', answer: null });
    expect(practiceAnswer(letter, 'Yes').answer?.body).toBe('Yes');
    expect(() => practiceLetter('question', 'x'.repeat(401), STYLE)).toThrow('too_long');
  });
  it('has no way to reach storage or the server', () => {
    const source = readFileSync(join(__dirname, '../../src/data/practice.ts'), 'utf8');
    const imports = [...source.matchAll(/from '([^']+)'/g)].map((m) => m[1]);
    expect(imports.length).toBeGreaterThan(0);
    for (const name of imports) expect(name).toMatch(/^@\/domain\//);
  });
});

it('maps server failures to codes', () => {
  expect(toErrorCode({ message: 'stamp_locked', code: 'P0001' }, 400)).toBe('stamp_locked');
  expect(toErrorCode({ message: 'TypeError: fetch failed' }, 0)).toBe('offline');
  expect(toErrorCode({ message: 'JWT expired', code: 'PGRST303' }, 401)).toBe('not_signed_in');
  expect(toErrorCode({ message: 'permission denied', code: '42501' }, 403)).toBe('not_allowed');
  expect(toErrorCode({ message: 'bad gateway' }, 502)).toBe('unknown');
});
