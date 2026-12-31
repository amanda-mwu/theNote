import { DatabaseSync } from 'node:sqlite';

import { createApi, type Enrollment, type Rpc } from '@/data/api';
import type { AuthPort, AuthUser, EmailChange, EmailChanged, Recovered, Recovery } from '@/data/auth';
import { Db, type SqlDriver } from '@/data/db';
import { migrate } from '@/data/migrations';
import { AccountScope, type SyncStatus, type Topic } from '@/data/scope';
import type { KeyValue } from '@/data/secureStore';
import { UnreadableDatabaseError, Vault, type DatabaseFiles } from '@/data/vault';
import { AppError, type ErrorCode } from '@/domain/errors';
import { TERMS_VERSION } from '@/domain/limits';
import type { Account, AgeBand, Child, Connection, Letter, LetterStyle } from '@/domain/types';
import type { MailboxPort } from '@/state/mailbox';
import { Runtime, type RuntimeDeps } from '@/state/runtime';

export const ANA = '00000000-0000-4000-8000-00000000000a';
export const BEN = '00000000-0000-4000-8000-00000000000b';
export const CAM = '00000000-0000-4000-8000-00000000000c';
export const STYLE: LetterStyle = { stationery: 'meadow', envelope: 'classic', stamp: 'heart', seal: 'flower' };

let counter = 0;
export const uuid = () => `10000000-0000-4000-8000-${String(++counter).padStart(12, '0')}`;

export const tick = (ms = 0) => new Promise<void>((resolve) => setTimeout(resolve, ms));
export async function until(condition: () => boolean, what = 'condition') {
  for (let i = 0; i < 400; i++) {
    if (condition()) return;
    await tick(5);
  }
  throw new Error(`timed out waiting for ${what}`);
}
export const codeOf = (promise: Promise<unknown>): Promise<ErrorCode | 'ok' | string> =>
  promise.then(() => 'ok', (error: unknown) => (error instanceof AppError ? error.code : String(error)));

/** Real SQLite behind the app's driver interface. */
export function nodeDriver(db: DatabaseSync): SqlDriver {
  return {
    exec: async (sql) => db.exec(sql),
    run: async (sql, params) => ({ changes: Number(db.prepare(sql).run(...params).changes) }),
    all: async <T>(sql: string, params: (string | number | null)[]) => db.prepare(sql).all(...params) as T[],
    close: async () => undefined, // tests look inside after closing
  };
}

export async function openDb(raw = new DatabaseSync(':memory:'), driver = nodeDriver(raw)) {
  const db = new Db(driver);
  await migrate(db);
  return { raw, db };
}

export class MemoryStore implements KeyValue {
  readonly values = new Map<string, string>();
  /** Runs before every write or removal; throw here to simulate being killed. */
  beforeWrite: () => void = () => undefined;
  async get(key: string) {
    return this.values.get(key) ?? null;
  }
  async set(key: string, value: string) {
    this.beforeWrite();
    this.values.set(key, value);
  }
  async remove(key: string) {
    this.beforeWrite();
    this.values.delete(key);
  }
}

/** Files survive closing, like on a device, and only open with the key they were made with. */
export class MemoryFiles implements DatabaseFiles {
  readonly files = new Map<string, { key: string; raw: DatabaseSync }>();
  failRemove = false;
  async open(name: string, key: string) {
    const file = this.files.get(name) ?? { key, raw: new DatabaseSync(':memory:') };
    if (file.key !== key) throw new UnreadableDatabaseError();
    this.files.set(name, file);
    return nodeDriver(file.raw);
  }
  async remove(name: string) {
    if (this.failRemove) throw new Error('file busy');
    this.files.delete(name);
  }
}

export function makeLetter(patch: Partial<Letter> = {}): Letter {
  return {
    id: uuid(), kind: 'note', mine: false, other_id: BEN, body: 'Hello', ...STYLE, sent_at: '2026-12-01T10:00:00.123456+00:00',
    answer: null, opened_at: null, favorite: false, archived: false, later: false, ...patch,
  };
}

const connection = (patch: Partial<Connection> = {}): Connection => ({
  id: 'conn-ben', user_id: BEN, display_name: 'Ben', avatar: 'fox', active: true, created_at: '2026-12-01T00:00:00Z',
  nickname: null, label: null, label_custom: null, color: null, favorite: false, muted: false, stationery: null, ...patch,
});

export function makeAccount(userId: string, band: AgeBand = 'adult', connections = [connection()]): Account {
  return {
    profile: {
      id: userId, display_name: 'Me', avatar: 'cat', age_band: band, status: 'active', note_id: null, note_id_lookup: false,
      terms_version: TERMS_VERSION, created_at: '2026-12-01T00:00:00Z',
    },
    preferences: {
      theme: 'system', stationery: 'meadow', envelope: 'classic', seal: 'flower', animations: true,
      haptics: true, celebrations: true,
    },
    connections, requests_in: [], requests_out: [], invitations: [], blocked: [],
    guardian: null, children: [], reports: [], notices: [],
  };
}

interface Mailbox { account: Account; state: string; enrollments?: Enrollment[]; children?: Child[]; letters: Map<string, Letter>; log: { id: string; removed: boolean }[] }
/** What happens to a call: refused, never arrives, or arrives while the reply gets lost. */
type Fault = ErrorCode | 'lost reply';

/** The parts of the server contract that the data layer depends on. */
export class FakeServer {
  readonly mailboxes = new Map<string, Mailbox>();
  readonly calls: { user: string; name: string; args: Record<string, unknown> }[] = [];
  readonly accepted: string[] = [];
  private faults: { name: string; fault: Fault }[] = [];
  private gates = new Map<string, { wait: Promise<void>; open: () => void }>();
  pageSize = 200;
  minVersion: string | undefined = '0.0.0';

  add(userId: string, band: AgeBand = 'adult', letters: Letter[] = []) {
    this.mailboxes.set(userId, { account: makeAccount(userId, band), state: 'active', letters: new Map(), log: [] });
    for (const letter of letters) this.put(userId, letter);
    return this.mailboxes.get(userId)!;
  }
  put(userId: string, letter: Letter) {
    const box = this.mailboxes.get(userId)!;
    box.letters.set(letter.id, letter);
    box.log.push({ id: letter.id, removed: false });
  }
  drop(userId: string, id: string) {
    const box = this.mailboxes.get(userId)!;
    box.letters.delete(id);
    box.log.push({ id, removed: true });
  }
  failNext(name: string, ...faults: Fault[]) {
    this.faults.push(...faults.map((fault) => ({ name, fault })));
  }
  /** Holds replies of `name` until the returned function is called. */
  hold(name: string) {
    let open = () => undefined as void;
    const wait = new Promise<void>((resolve) => (open = resolve));
    this.gates.set(name, { wait, open });
    return () => {
      this.gates.delete(name);
      open();
    };
  }
  count(name: string) {
    return this.calls.filter((c) => c.name === name).length;
  }

  rpcFor = (user: string): Rpc => async (name, args = {}) => {
    this.calls.push({ user, name, args });
    const at = this.faults.findIndex((f) => f.name === name);
    const fault = at === -1 ? null : this.faults.splice(at, 1)[0]!.fault;
    if (fault && fault !== 'lost reply') throw new AppError(fault);
    // The server answers with its state at this moment; the network may deliver it later.
    const reply = structuredClone(this.handle(user, name, args));
    await this.gates.get(name)?.wait;
    if (fault) throw new AppError('offline');
    return reply;
  };

  private handle(user: string, name: string, args: Record<string, unknown>): unknown {
    const box = this.mailboxes.get(user);
    if (name === 'my_status') return { state: box?.state ?? 'needs_profile', min_app_version: this.minVersion, enrollments: box?.enrollments ?? [], children: box?.children ?? [] };
    if (!box) throw new AppError('no_profile');
    if (name === 'accept_guardian' && box.enrollments?.some((e) => e.enrollment_id === args.p_enrollment_id)) {
      box.state = 'active';
      return { ok: true };
    }
    if (name === 'child_release' && box.children) {
      box.children = box.children.filter((c) => c.child_id !== args.p_child_id);
      return { ok: true };
    }
    if (box.state !== 'active') throw new AppError(box.state as ErrorCode);
    switch (name) {
      case 'sync_account':
        return box.account;
      case 'sync_letters': {
        const from = args.p_cursor === null ? 0 : Number(args.p_cursor);
        if (Number.isNaN(from)) throw new AppError('invalid_input');
        const page = box.log.slice(from, from + this.pageSize);
        const ids = [...new Set(page.map((entry) => entry.id))];
        return {
          letters: ids.flatMap((id) => box.letters.get(id) ?? []),
          removed: ids.filter((id) => !box.letters.has(id)),
          cursor: String(from + page.length),
          has_more: from + page.length < box.log.length,
        };
      }
      case 'send_letter': {
        const id = args.p_id as string;
        const old = box.letters.get(id);
        if (old) return { letter: old };
        this.accepted.push(id);
        const letter = makeLetter({
          id, kind: args.p_kind as Letter['kind'], mine: true, body: args.p_body as string, sent_at: '2026-12-20T09:00:00Z',
          stationery: args.p_stationery, envelope: args.p_envelope, stamp: args.p_stamp, seal: args.p_seal,
        } as Partial<Letter>);
        this.put(user, letter);
        return { letter };
      }
      case 'send_answer': {
        const letter = box.letters.get(args.p_letter_id as string);
        if (!letter) throw new AppError('not_found');
        if (letter.answer && letter.answer.body !== args.p_body) throw new AppError('already_answered');
        const answered: Letter = {
          ...letter, answer: { body: args.p_body as string, stationery: 'meadow', answered_at: '2026-12-20T09:00:00Z' },
        };
        this.put(user, answered);
        return { letter: answered };
      }
      case 'set_letter_state': {
        const letter = box.letters.get(args.p_letter_id as string);
        if (!letter) throw new AppError('not_found');
        const { opened, deleted, ...rest } = args.p_patch as Record<string, boolean>;
        if (deleted) this.drop(user, letter.id);
        else this.put(user, { ...letter, ...rest, opened_at: opened ? '2026-12-20T09:00:00Z' : letter.opened_at });
        return null;
      }
      case 'create_mailbox_key':
        return { key: String(this.count(name)).padStart(64, 'e') };
      case 'set_preferences':
        Object.assign(box.account.preferences, args.p_patch);
        return null;
      case 'set_connection_prefs':
        Object.assign(box.account.connections.find((c) => c.id === args.p_id)!, args.p_patch);
        return null;
      default:
        return { ok: true };
    }
  }
}

/** One account without the session around it. Reuse `raw` to "start the app again"; `driver` replaces it. */
export async function openScope(
  server: FakeServer,
  options: { userId?: string; raw?: DatabaseSync; driver?: SqlDriver; online?: boolean } = {},
) {
  const { raw, db } = await openDb(options.raw, options.driver);
  const clock = { now: Date.parse('2026-12-20T12:00:00Z') };
  const net = { online: options.online ?? true };
  const timers: { task: () => void; ms: number }[] = [];
  const seen = { accountErrors: [] as ErrorCode[], topics: [] as Topic[], status: null as SyncStatus | null };
  const userId = options.userId ?? ANA;
  const scope = new AccountScope(
    userId,
    db,
    createApi(server.rpcFor(userId)),
    {
      now: () => clock.now,
      random: () => 0.5,
      uuid,
      online: () => net.online,
      setTimer: (task, ms) => {
        const timer = { task, ms };
        timers.push(timer);
        return () => void timers.splice(timers.indexOf(timer) >>> 0, 1);
      },
    },
    {
      changed: (topics) => void seen.topics.push(...topics),
      status: (status) => void (seen.status = status),
      accountError: (code) => void seen.accountErrors.push(code),
    },
  );
  await scope.start();
  return { scope, raw, db, clock, net, timers, seen };
}

export class FakeAuth implements AuthPort {
  user: AuthUser | null = null;
  sessionValid = true;
  readonly requests: { email: string; request: unknown }[] = [];
  private readonly listeners = new Set<(user: AuthUser | null) => void>();
  constructor(private readonly server: FakeServer) {}
  current = async () => this.user;
  /** Changes with every new sign-in, also of the same person. */
  signInId = 's1';
  session = async () => (this.user ? this.signInId : null);
  subscribe(listener: (user: AuthUser | null) => void) {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  }
  signIn(user: AuthUser) {
    this.user = user;
    this.sessionValid = true;
    for (const listener of this.listeners) listener(user);
  }
  requestCode = async (email: string, request: unknown) => void this.requests.push({ email, request });
  verifyCode = async (email: string): Promise<AuthUser> => {
    this.user = { id: email.startsWith('ben') ? BEN : ANA, email };
    return this.user;
  };
  requestEmailChange = async (newEmail: string) => void this.requests.push({ email: newEmail, request: 'change' });
  /** `11111111` and `22222222` are the right codes. */
  confirmEmailChange = async ({ newEmail, oldCode, newCode }: EmailChange): Promise<EmailChanged> => {
    if (!this.user) throw new AppError('not_signed_in');
    if (oldCode !== '11111111' || newCode !== '22222222') throw new AppError('wrong_code');
    this.user = { ...this.user, email: newEmail };
    return { user: this.user, othersSignedOut: true };
  };
  requestRecovery = async (_code: string, newEmail: string) => void this.requests.push({ email: newEmail, request: 'recovery' });
  /** `33333333` is the right mailed code. */
  finishRecovery = async ({ mailedCode }: Recovery): Promise<Recovered> => {
    if (mailedCode !== '33333333') throw new AppError('wrong_code');
    return { moved: true, codeSent: true };
  };
  refresh = async () => this.sessionValid;
  signOut = async () => void (this.user = null);
  setActive = () => undefined;
  rpcFor(userId: string): Rpc {
    const rpc = this.server.rpcFor(userId);
    return async (name, args) => {
      if (this.user?.id !== userId || !this.sessionValid) throw new AppError('not_signed_in');
      return rpc(name, args);
    };
  }
}

export function makeRuntime(server = new FakeServer()) {
  const auth = new FakeAuth(server);
  const keys = new MemoryStore();
  const files = new MemoryFiles();
  const reminders = {
    scheduled: null as string | null, state: 'undetermined' as 'granted' | 'denied' | 'undetermined', answer: 'granted' as const, asked: 0,
    permission: async () => reminders.state,
    request: async () => {
      reminders.asked++;
      return (reminders.state = reminders.answer);
    },
    schedule: async (hour: number, minute: number) => void (reminders.scheduled = `${hour}:${minute}`),
    cancel: async () => void (reminders.scheduled = null),
  };
  /** The home screen. `calls` in the order they came; `record` is what lies there now. */
  const mailbox = {
    record: null as string | null, mayCheck: false, calls: [] as string[], fails: false,
    /** The iPhone's half: tests/data/mailbox-looks.test.ts sets it. */
    looks: undefined as MailboxPort['looks'],
    show(record: string, mayCheck: boolean, _mayAsk: boolean) {
      if (mailbox.fails) throw new Error('no widgets here');
      Object.assign(mailbox, { record, mayCheck });
      mailbox.calls.push((JSON.parse(record) as { mail: string }).mail);
    },
    clear() {
      if (mailbox.fails) throw new Error('no widgets here');
      Object.assign(mailbox, { record: null, mayCheck: false });
      mailbox.calls.push('clear');
    },
    get mail() {
      return mailbox.record === null ? null : (JSON.parse(mailbox.record) as { mail: string }).mail;
    },
  };
  const signal = { applies: null as boolean | null, shared: true, maxAge: null as number | null, reads: 0 };
  const first = { launch: false };
  let keyNumber = 0;
  const vault = () => new Vault(keys, files, () => String(++keyNumber).padStart(64, '0'));
  const deps: RuntimeDeps = {
    auth,
    vault: vault(),
    deviceStore: keys,
    reminders,
    mailbox,
    version: '1.4.0',
    ageSignal: {
      applies: async () => signal.applies,
      read: async () => {
        signal.reads++;
        return { shared: signal.shared, maxAge: signal.maxAge };
      },
    },
    isFirstLaunch: async () => first.launch,
    markLaunched: async () => void (first.launch = false),
    now: () => Date.parse('2026-12-23T12:00:00Z'),
    random: () => 0.5,
    uuid,
    setTimer: () => () => undefined,
  };
  const runtime = new Runtime(deps);
  /** Only what is stored survives, not what the ended app was in the middle of. */
  const restart = () => new Runtime({ ...deps, vault: vault() });
  const state = () => runtime.store.getState();
  return { server, auth, keys, files, reminders, mailbox, signal, first, deps, runtime, state, restart };
}
