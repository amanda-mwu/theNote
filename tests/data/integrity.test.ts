/**
 * The local database as a real file: killed at every step, made by an older version, damaged, and filled again.
 * A kill is a copy of the files at that moment, opened by a new "process"; the old one never runs on.
 */
import { closeSync, copyFileSync, existsSync, mkdtempSync, openSync, readdirSync, rmSync, truncateSync, writeSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

import { Db, type SqlDriver } from '@/data/db';
import { putLetter } from '@/data/letters';
import { MIGRATIONS, migrate } from '@/data/migrations';
import type { KeyValue } from '@/data/secureStore';
import { readSetting, writeSetting } from '@/data/settings';
import { UnreadableDatabaseError, Vault, type DatabaseFiles } from '@/data/vault';
import type { Letter } from '@/domain/types';
import { Runtime } from '@/state/runtime';

import { ANA, BEN, FakeServer, MemoryStore, STYLE, makeAccount, makeLetter, makeRuntime, nodeDriver, openScope, until } from './helpers';

const folder = mkdtempSync(join(tmpdir(), 'the-note-test-'));
const opened: DatabaseSync[] = [];
let files = 0;
const newFile = () => join(folder, `${++files}.db`);

/** Same journal as on the phone. `synchronous` matters only when the power fails, which no test here claims. */
function openFile(path: string) {
  const raw = new DatabaseSync(path);
  opened.push(raw);
  raw.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = OFF;');
  return raw;
}
afterAll(() => {
  for (const raw of opened) if (raw.isOpen) raw.close();
  rmSync(folder, { recursive: true, force: true });
});

/** Runs `task`, kills it before driver call number `at` and returns the files left behind; null if it finished first. */
async function killedAt(at: number, path: string, task: (driver: SqlDriver) => Promise<unknown>): Promise<string | null> {
  const raw = openFile(path);
  const real = nodeDriver(raw);
  const end: { left: string | null; die: () => void } = { left: null, die: () => undefined };
  const death = new Promise<void>((resolve) => (end.die = resolve));
  let calls = 0;
  const step = <T>(run: () => Promise<T>): Promise<T> => {
    if (end.left === null && ++calls === at) {
      end.left = newFile();
      for (const suffix of ['', '-wal']) if (existsSync(path + suffix)) copyFileSync(path + suffix, end.left + suffix);
      end.die();
    }
    return end.left === null ? run() : new Promise<T>(() => undefined);
  };
  await Promise.race([
    death,
    task({
      exec: (sql) => step(() => real.exec(sql)),
      run: (sql, params) => step(() => real.run(sql, params)),
      all: <T>(sql: string, params: (string | number | null)[]) => step(() => real.all<T>(sql, params)),
      close: async () => undefined,
    }),
  ]);
  raw.close();
  return end.left;
}

/** Made by the first version, with one letter, one draft and one letter that waits. */
async function oldFile() {
  const path = newFile();
  const raw = openFile(path);
  await migrate(new Db(nodeDriver(raw)), MIGRATIONS.slice(0, 1));
  const waiting = { id: 'waiting-letter', kind: 'note', connectionId: 'conn-ben', body: 'old and unsent', ...STYLE };
  raw.exec(`
    INSERT INTO letters VALUES ('old', 'note', 0, 'someone', 'Köln', 'meadow', 'classic', 'heart', 'flower', 5, NULL, NULL, NULL,
      '2026-12-02T00:00:00.000Z', 1, 1, 0, 'koln');
    INSERT INTO drafts VALUES ('note', 'note', 'conn-ben', NULL, 'old draft', '{}', 1);
    INSERT INTO outbox (id, kind, target, payload, status, created_at)
      VALUES ('waiting-letter', 'letter', 'conn-ben', '${JSON.stringify(waiting)}', 'waiting', 1);`);
  raw.close();
  return path;
}

describe('killed at any step', () => {
  /** A phone with letters, where each side has something the other does not know yet. */
  async function prepare() {
    const server = new FakeServer();
    server.pageSize = 2;
    const liked = makeLetter({ body: 'liked' });
    const dropped = makeLetter({ body: 'dropped' });
    const question = makeLetter({ body: 'why?', kind: 'question', mine: true });
    server.add(ANA, 'adult', [liked, dropped, question]);
    const path = newFile();
    const raw = openFile(path);
    const p = await openScope(server, { raw });
    await p.scope.sync();
    p.net.online = false;
    await p.scope.patch((o) => o.setLetterState(liked.id, { favorite: true }));
    await p.scope.patch((o) => o.setConnectionPrefs('conn-ben', { nickname: 'Benny' }));
    await p.scope.moveDraft('note', 'note', { kind: 'note', connectionId: 'conn-ben', letterId: null, body: 'half a thought', style: {} });
    await p.scope.sendLetter({ kind: 'note', connectionId: 'conn-ben', body: 'written offline', style: STYLE });
    raw.close();
    server.drop(ANA, dropped.id);
    server.put(ANA, { ...question, opened_at: '2026-12-03T00:00:00Z', answer: { body: 'because', stationery: 'meadow', answered_at: '2026-12-02T00:00:00Z' } });
    for (let i = 0; i < 3; i++) server.put(ANA, makeLetter({ body: `new ${i}`, archived: i === 1 }));
    return { server, path };
  }
  const short = (letters: Pick<Letter, 'id' | 'body' | 'favorite' | 'archived' | 'answer'>[]) =>
    letters.map((l) => JSON.stringify([l.id, l.body, l.favorite, l.archived, l.answer?.body])).sort();

  it('a sync ends with every letter once, every change made and nothing sent twice', async () => {
    const positions = new Set<unknown>();
    let kills = 0;
    for (let at = 1; ; at++) {
      const { server, path } = await prepare();
      const left = await killedAt(at, path, async (driver) => (await openScope(server, { driver })).scope.sync());
      if (left === null) break;
      kills++;
      const raw = openFile(left);
      positions.add(raw.prepare(`SELECT value FROM settings WHERE key = 'cursor'`).get()?.value);
      const p = await openScope(server, { raw });
      // Also before the next sync the letter written offline is somewhere to be seen.
      const visible = [...(await p.scope.outbox.list()).filter((i) => i.kind === 'letter'), ...(await p.scope.find({}, { query: 'offline' })).items];
      expect([at, visible.length]).toEqual([at, 1]);
      await p.scope.sync();
      const box = server.mailboxes.get(ANA)!;
      const here = (await p.scope.find({}, { limit: 100 })).items.map((i) => i.letter);
      expect([at, short(here)]).toEqual([at, short([...box.letters.values()])]);
      expect([at, server.accepted.length]).toEqual([at, 1]);
      expect(here.find((l) => l.body === 'liked')?.favorite).toBe(true);
      expect((await p.scope.find({}, { query: 'because' })).items).toHaveLength(1);
      expect([(await p.scope.account())!, box.account].map((a) => a.connections[0]!.nickname)).toEqual(['Benny', 'Benny']);
      expect(raw.prepare('SELECT count(*) AS n FROM outbox').get()).toEqual({ n: 0 });
      expect(await p.scope.drafts()).toMatchObject([{ body: 'half a thought' }]);
      raw.close();
    }
    // It was killed inside and between the pages, not only at the beginning.
    expect(kills).toBeGreaterThan(50);
    expect(positions.size).toBeGreaterThan(3);
  }, 120_000);

  it('a letter being sent is in the drafts or in the outbox, never in neither or both', async () => {
    const seen = new Set<string>();
    for (let at = 1; ; at++) {
      const server = new FakeServer();
      server.add(ANA);
      const path = newFile();
      const raw = openFile(path);
      const before = await openScope(server, { raw });
      await before.scope.sync();
      const draft = { kind: 'note', connectionId: 'conn-ben', letterId: null, body: 'dear Ben', style: STYLE } as const;
      await before.scope.moveDraft('note', 'note', draft);
      raw.close();
      const left = await killedAt(at, path, async (driver) => {
        const p = await openScope(server, { driver, online: false });
        await p.scope.sendLetter({ kind: 'note', connectionId: 'conn-ben', body: 'dear Ben', style: STYLE, draftId: 'note' });
        await p.scope.drafts(); // one step after the commit
      });
      if (left === null) break;
      const after = await openScope(server, { raw: openFile(left), online: false });
      const [drafts, waiting] = [await after.scope.drafts(), await after.scope.outbox.list()];
      expect([at, drafts.length + waiting.length]).toEqual([at, 1]);
      seen.add(drafts.length ? 'draft' : 'outbox');
    }
    expect(seen.size).toBe(2);
  }, 60_000);

  it('an account, a letter and a draft from the time of collected stamps go on as before', async () => {
    const raw = openFile(newFile());
    await migrate(new Db(nodeDriver(raw)), MIGRATIONS.slice(0, 2));
    const put = (table: string, row: Record<string, string | number | null>) =>
      raw.prepare(`INSERT INTO ${table} (${Object.keys(row).join()}) VALUES (${Object.keys(row).map(() => '?').join()})`).run(...Object.values(row));
    const account = makeAccount(ANA);
    put('settings', { key: 'newStamp', value: '"crane"' });
    put('settings', {
      key: 'account', value: JSON.stringify({
        ...account, preferences: { ...account.preferences, stamp: 'cat' }, stamps: { giving_days: 5, unlocked: [{ stamp: 'cat', unlocked_at: '2026-12-01T00:00:00Z' }] },
      }),
    });
    put('drafts', { id: 'note', kind: 'note', connection_id: 'conn-ben', letter_id: null, body: 'old draft', style: '{"stamp":"cat","seal":"star"}', updated_at: 1 });
    const letter = { kind: 'note', connectionId: 'conn-ben', body: 'refused', ...STYLE, stamp: 'golden' };
    put('outbox', { id: 'refused', kind: 'letter', target: 'conn-ben', payload: JSON.stringify({ id: 'refused', ...letter }), status: 'attention', error: 'stamp_locked', created_at: 1, person: BEN });
    put('outbox', { id: 'preferences', kind: 'preferences', target: 'me', payload: '{"stamp":"cat"}', status: 'waiting', created_at: 2 });

    const server = new FakeServer();
    server.add(ANA);
    const { scope } = await openScope(server, { raw, online: false });
    expect(await scope.account()).toEqual(account);
    expect(await scope.drafts()).toMatchObject([{ id: 'note', body: 'old draft', style: { seal: 'star' } }]);
    const [item, ...rest] = await scope.outbox.list();
    expect(rest).toEqual([]);
    expect(item).toMatchObject({ id: 'refused', status: 'attention', error: 'unknown' });
    expect(raw.prepare(`SELECT count(*) AS n FROM settings WHERE key = 'newStamp'`).get()!.n).toBe(0);

    const again = await openScope(server, { raw });
    await again.scope.sync();
    expect(await again.scope.retry('refused')).toMatchObject({ status: 'sent', letter: { stamp: 'golden' } });
    expect(server.calls.some((c) => c.name === 'set_preferences')).toBe(false);
  });

  it('an upgrade is complete or not begun, and is finished at the next launch', async () => {
    const versions = new Set<unknown>();
    for (let at = 1; ; at++) {
      const left = await killedAt(at, await oldFile(), async (driver) => {
        const db = new Db(driver);
        await migrate(db);
        await db.first('PRAGMA user_version'); // one step after the commit
      });
      if (left === null) break;
      const raw = openFile(left);
      versions.add(raw.prepare('PRAGMA user_version').get()!.user_version);
      await migrate(new Db(nodeDriver(raw)));
      expect({ ...raw.prepare('SELECT id, person FROM outbox').get() }).toEqual({ id: 'waiting-letter', person: null });
    }
    expect([...versions]).toEqual(MIGRATIONS.map((_, i) => i + 1));
  });
});

it('a database of the first version keeps its letters and drafts, and its unsent letter goes out', async () => {
  const server = new FakeServer();
  server.add(ANA);
  const p = await openScope(server, { raw: openFile(await oldFile()) });
  expect((await p.scope.find({ archived: true, favorite: true }, { query: 'köln' })).items).toHaveLength(1);
  expect(await p.scope.drafts()).toMatchObject([{ body: 'old draft' }]);
  await p.scope.sync();
  expect(server.accepted).toEqual(['waiting-letter']);
});

/** Files on disk behind the vault, opened with the same first steps as `platform/files.ts`, without the cipher. */
class DiskFiles implements DatabaseFiles {
  private readonly id = ++files;
  private readonly connections = new Set<DatabaseSync>();
  /** Every file only opens with the key it was made with. */
  private readonly keys = new Map<string, string>();
  path = (name: string) => join(folder, `vault-${this.id}-${name}`);
  names = () => readdirSync(folder).filter((f) => f.startsWith(`vault-${this.id}-`) && f.endsWith('.db')).map((f) => f.replace(/^vault-\d+-/, ''));
  async open(name: string, key: string): Promise<SqlDriver> {
    if (existsSync(this.path(name)) && this.keys.get(name) !== key) throw new UnreadableDatabaseError();
    this.keys.set(name, key);
    const raw = new DatabaseSync(this.path(name));
    this.connections.add(raw);
    opened.push(raw);
    try {
      raw.prepare('SELECT count(*) FROM sqlite_master').get();
      raw.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = OFF;');
    } catch (error) {
      raw.close();
      throw /not a database/i.test(String(error)) ? new UnreadableDatabaseError() : error;
    }
    return { ...nodeDriver(raw), close: async () => void (raw.isOpen && raw.close()) };
  }
  async remove(name: string) {
    // Fails on Windows while somebody still has the file open.
    for (const suffix of ['', '-wal', '-shm']) rmSync(this.path(name) + suffix, { force: true });
  }
  /** The process ends. */
  stop() {
    for (const raw of this.connections) if (raw.isOpen) raw.close();
    this.connections.clear();
  }
}

describe('a damaged file', () => {
  const name = `note-${ANA}.db`;

  let keyNumber = 0;
  const randomKey = () => (++keyNumber).toString(16).padStart(64, '0');

  /** The app was used and closed: letters on many pages, a draft, a letter that waits, a reminder. */
  async function phone(count = 300) {
    const t = makeRuntime();
    const disk = new DiskFiles();
    const deps = { ...t.deps, vault: new Vault(t.keys, disk, randomKey) };
    const letters = Array.from({ length: count }, (_, i) => makeLetter({ body: `letter ${i} ${'long '.repeat(200)}`, opened_at: '2026-12-02T00:00:00Z' }));
    t.server.add(ANA, 'adult', letters);
    t.auth.user = { id: ANA, email: 'ana@example.test' };
    const launch = async (online = true) => {
      disk.stop();
      const runtime = new Runtime(deps);
      runtime.setOnline(online);
      await runtime.start();
      return runtime;
    };
    await (await launch()).scope().sync();
    const offline = await launch(false);
    await offline.setReminder({ enabled: true, hour: 8, minute: 30 });
    const scope = offline.scope();
    await writeSetting(scope.db, 'mailboxColor', 'espresso');
    await scope.moveDraft('note', 'note', { kind: 'note', connectionId: 'conn-ben', letterId: null, body: 'my draft', style: {} });
    await scope.sendLetter({ kind: 'note', connectionId: 'conn-ben', body: 'my unsent letter', style: STYLE });
    disk.stop();
    const raw = new DatabaseSync(disk.path(name));
    raw.exec('PRAGMA wal_checkpoint(TRUNCATE)');
    raw.close();
    return { ...t, disk, launch, count, path: disk.path(name) };
  }
  type Phone = Awaited<ReturnType<typeof phone>>;

  function overwrite(path: string, from: number, bytes: number) {
    const file = openSync(path, 'r+');
    writeSync(file, Buffer.alloc(bytes, 0x5a), 0, bytes, from);
    closeSync(file);
  }
  /** Overwrites the first page of a table or index, as failing storage might. */
  function damage(path: string, table: string) {
    const raw = new DatabaseSync(path);
    const { rootpage } = raw.prepare('SELECT rootpage FROM sqlite_master WHERE name = ?').get(table) as { rootpage: number };
    const { page_size } = raw.prepare('PRAGMA page_size').get() as { page_size: number };
    raw.close();
    overwrite(path, (rootpage - 1) * page_size, page_size);
  }

  async function expectWhole(t: Phone, runtime: Runtime, words: 'kept' | 'lost') {
    expect(runtime.store.getState().session).toMatchObject({ state: 'ready', error: null });
    await runtime.scope().sync({ fresh: true });
    expect(runtime.store.getState().sync.error).toBeNull();
    const { items } = await runtime.scope().find({}, { limit: 1_000, query: 'letter' });
    expect(items).toHaveLength(t.count + (words === 'kept' ? 1 : 0));
    expect(t.server.accepted).toHaveLength(words === 'kept' ? 1 : 0);
    expect((await runtime.scope().drafts()).map((d) => d.body)).toEqual(words === 'kept' ? ['my draft'] : []);
    expect(await runtime.scope().outbox.list()).toEqual([]);
  }

  it('among the letters: noticed while reading, whole again at the next launch, with everything written here', async () => {
    const t = await phone();
    damage(t.path, 'letters');
    await expect((await t.launch(false)).scope().find({}, { query: 'letter' })).rejects.toThrow('malformed');
    const runtime = await t.launch();
    await expectWhole(t, runtime, 'kept');
    expect(await runtime.reminder()).toMatchObject({ enabled: true, hour: 8, minute: 30 });
    expect(await readSetting(runtime.scope().db, 'mailboxColor')).toBe('espresso');
    // Repaired once and not again: this launch needs no server, and nothing is left behind.
    expect((await t.launch(false)).store.getState().session.state).toBe('ready');
    expect([...t.keys.values.keys()].sort()).toEqual(['thenote.accounts', `thenote.dbkey.${ANA}`]);
  });

  it('in the settings: whole again at once', async () => {
    const t = await phone();
    damage(t.path, 'settings');
    await expectWhole(t, await t.launch(), 'kept');
  });

  it('in the outbox: what can still be read is kept', async () => {
    const t = await phone();
    damage(t.path, 'outbox');
    const runtime = await t.launch();
    expect(runtime.store.getState().session.state).toBe('ready');
    expect((await runtime.scope().drafts()).map((d) => d.body)).toEqual(['my draft']);
    expect(await runtime.reminder()).toMatchObject({ enabled: true });
  });

  it.each([
    ['at its beginning', (path: string) => overwrite(path, 0, 100)],
    ['cut short', (path: string) => truncateSync(path, 6_000)],
  ])('%s: filled again from the server', async (_, harm) => {
    const t = await phone();
    harm(t.path);
    await expectWhole(t, await t.launch(), 'lost');
  });

  it('is forgotten when the person signs out', async () => {
    const t = await phone();
    damage(t.path, 'letters');
    const runtime = await t.launch(false);
    await runtime.scope().find({}).catch(() => undefined);
    await runtime.leave();
    expect([existsSync(t.path), t.keys.values.size]).toEqual([false, 0]);
  });

  it('is not assumed after any other failure: nothing is deleted', async () => {
    const t = await phone();
    const open = t.disk.open.bind(t.disk);
    t.disk.open = async (file, key) => ({
      ...(await open(file, key)),
      all: async () => Promise.reject(new Error('Error code 10: disk I/O error')),
    });
    expect((await t.launch()).store.getState().session).toMatchObject({ state: 'loading', error: 'unknown' });
    t.disk.open = open;
    expect(await (await t.launch(false)).scope().outbox.list()).toMatchObject([{ letter: { body: 'my unsent letter' } }]);
  });

  it('is not assumed for a database of a newer version of the app', async () => {
    const disk = new DiskFiles();
    const vault = new Vault(new MemoryStore(), disk, () => 'b'.repeat(64));
    const db = await vault.open(ANA);
    await db.run(`INSERT INTO removed VALUES ('kept')`);
    await db.run(`PRAGMA user_version = ${MIGRATIONS.length + 1}`);
    await db.close();
    await expect(vault.open(ANA)).rejects.toThrow('newer version');
    expect(await nodeDriver(openFile(disk.path(name))).all('SELECT id FROM removed', [])).toMatchObject([{ id: 'kept' }]);
  });

  describe('its repair', () => {
    const MARK = 'thenote.damaged';
    /** Noticed as damaged while it was in use, then the app was closed. */
    async function damagedPhone() {
      const t = await phone(12);
      damage(t.path, 'letters');
      t.keys.values.set(MARK, JSON.stringify([ANA]));
      return t;
    }
    /** Opens the account and ends the process before step number `at`; false when it finished first. */
    async function killedAtStep(t: Phone, at: number): Promise<string | false> {
      const end: { before: string | false; die: () => void } = { before: false, die: () => undefined };
      const death = new Promise<void>((resolve) => (end.die = resolve));
      let steps = 0;
      const step = <T>(what: string, run: () => Promise<T>): Promise<T> => {
        if (end.before === false && ++steps === at) {
          end.before = what;
          end.die();
        }
        return end.before === false ? run() : new Promise<T>(() => undefined);
      };
      const keys: KeyValue = {
        get: (key) => step('read a key', () => t.keys.get(key)),
        set: (key, value) => step(`write ${key}`, () => t.keys.set(key, value)),
        remove: (key) => step(`remove ${key}`, () => t.keys.remove(key)),
      };
      const disk: DatabaseFiles = {
        open: (file, key) => step(`open ${file}`, async () => {
          const driver = await t.disk.open(file, key);
          return {
            exec: (sql) => step(sql, () => driver.exec(sql)),
            run: (sql, params) => step(sql, () => driver.run(sql, params)),
            all: <T>(sql: string, params: (string | number | null)[]) => step(sql, () => driver.all<T>(sql, params)),
            close: () => step('close', () => driver.close()),
          };
        }),
        remove: (file) => step(`delete ${file}`, () => t.disk.remove(file)),
      };
      await Promise.race([death, new Vault(keys, disk, randomKey).open(ANA).then((db) => db.close())]);
      t.disk.stop();
      return end.before;
    }
    const nothingLeft = (t: Phone) => [t.disk.names(), [...t.keys.values.keys()]];

    it('keeps every word when the app is ended at any step, and sends nothing twice', async () => {
      const failures: string[] = [];
      let kills = 0;
      for (let at = 1; ; at++) {
        const t = await damagedPhone();
        const before = await killedAtStep(t, at);
        if (before === false) break;
        kills++;
        try {
          await expectWhole(t, await t.launch(), 'kept');
          await expectWhole(t, await t.launch(), 'kept');
          expect(nothingLeft(t)).toEqual([[expect.any(String)], ['thenote.accounts', `thenote.dbkey.${ANA}`]]);
        } catch (error) {
          failures.push(`${at}, before "${before.slice(0, 60)}": ${String(error).replace(/\s+/g, ' ').slice(0, 200)}`);
        }
        t.disk.stop();
      }
      expect(failures).toEqual([]);
      expect(kills).toBeGreaterThan(30);
    }, 120_000);

    it('can be ended a second time, during the repair that follows', async () => {
      for (let first = 1; ; first += 7) {
        const t = await damagedPhone();
        if (!(await killedAtStep(t, first))) break;
        for (let second = 40; second > 0; second -= 9) await killedAtStep(t, second);
        await expectWhole(t, await t.launch(), 'kept');
      }
    }, 120_000);

    it('leaves nothing behind when the person signs out, wherever it was ended', async () => {
      for (let at = 1; ; at++) {
        const t = await damagedPhone();
        const before = await killedAtStep(t, at);
        if (before === false) break;
        const vault = new Vault(t.keys, t.disk, randomKey);
        await (at % 2 ? vault.wipe(ANA) : vault.wipeAllExcept(BEN));
        expect([before, ...nothingLeft(t)]).toEqual([before, [], []]);
      }
    }, 120_000);

    it('is not asked for by a file that was signed out of meanwhile', async () => {
      const t = await phone(1);
      const vault = new Vault(t.keys, t.disk, randomKey);
      const drain = () => vault.wipeAllExcept(ANA); // waits its turn behind the mark
      const old = await vault.open(ANA);
      old.onDamage();
      await drain();
      expect(t.keys.values.get(MARK)).toBe(JSON.stringify([ANA])); // while signed in it is
      await old.close();
      await vault.wipe(ANA);
      old.onDamage(); // a read that was still under way
      await drain();
      expect(nothingLeft(t)).toEqual([[], []]);
      const again = await vault.open(ANA);
      old.onDamage();
      await drain();
      expect(t.keys.values.has(MARK)).toBe(false); // nor is the file of the next sign-in marked
      await again.close();
    });

    const faults: [string, (t: Phone) => () => void][] = [
      ['the disk is full', (t) => {
        const open = t.disk.open.bind(t.disk);
        t.disk.open = async (file, key) => {
          const driver = await open(file, key);
          return { ...driver, run: async (sql, params) => (/^(CREATE|INSERT)/.test(sql) ? Promise.reject(new Error('database or disk is full')) : driver.run(sql, params)) };
        };
        return () => void (t.disk.open = open);
      }],
      ['the last rows do not fit', (t) => {
        const open = t.disk.open.bind(t.disk);
        t.disk.open = async (file, key) => {
          const driver = await open(file, key);
          return { ...driver, run: async (sql, params) => (/^INSERT INTO outbox/.test(sql) ? Promise.reject(new Error('database or disk is full')) : driver.run(sql, params)) };
        };
        return () => void (t.disk.open = open);
      }],
      ['files cannot be deleted', (t) => {
        const remove = t.disk.remove.bind(t.disk);
        t.disk.remove = async () => Promise.reject(new Error('EBUSY'));
        return () => void (t.disk.remove = remove);
      }],
      ['secure storage takes no new key', (t) => {
        const set = t.keys.set.bind(t.keys);
        t.keys.set = async (key, value) => (key.includes('dbkey') ? Promise.reject(new Error('User interaction is not allowed')) : set(key, value));
        return () => void (t.keys.set = set);
      }],
    ];
    it.each(faults)('waits, with the old file untouched, while %s', async (_, begin) => {
      const t = await damagedPhone();
      const end = begin(t);
      for (let i = 0; i < 2; i++) expect((await t.launch()).store.getState().session).toMatchObject({ state: 'loading', error: 'unknown' });
      expect(t.disk.names()).toContain(name);
      end();
      await expectWhole(t, await t.launch(), 'kept');
      expect(t.disk.names()).toHaveLength(1);
    });

    it('does not mind that only the old file cannot be deleted yet', async () => {
      const t = await damagedPhone();
      const remove = t.disk.remove.bind(t.disk);
      t.disk.remove = async (file) => (file === name ? Promise.reject(new Error('EBUSY')) : remove(file));
      await expectWhole(t, await t.launch(), 'kept');
      await expectWhole(t, await t.launch(), 'kept');
      t.disk.remove = remove;
      await t.launch();
      expect(nothingLeft(t)).toEqual([[expect.not.stringMatching(name)], ['thenote.accounts', `thenote.dbkey.${ANA}`]]);
    });

    it('never touches a file of a newer version, not even a marked one', async () => {
      const t = await damagedPhone();
      const version = (n: number) => {
        t.disk.stop();
        const raw = new DatabaseSync(t.path);
        raw.exec(`PRAGMA user_version = ${n}`);
        raw.close();
      };
      version(MIGRATIONS.length + 1);
      expect((await t.launch()).store.getState().session).toMatchObject({ state: 'loading', error: 'unknown' });
      version(MIGRATIONS.length); // the newer version of the app is back
      await expectWhole(t, await t.launch(), 'kept');
    });

    it('takes a missing table for an empty one', async () => {
      const t = await damagedPhone();
      const raw = new DatabaseSync(t.path);
      raw.exec('DROP TABLE drafts');
      raw.close();
      const runtime = await t.launch(false);
      expect(await runtime.scope().outbox.list().catch(String)).toMatchObject([{ letter: { body: 'my unsent letter' } }]);
      expect(await runtime.scope().drafts()).toEqual([]);
    });

    it('works again for the file it made', async () => {
      const t = await damagedPhone();
      for (let i = 0; i < 3; i++) {
        const runtime = await t.launch(false);
        const [current] = t.disk.names();
        await runtime.scope().outbox.list();
        t.disk.stop();
        damage(t.disk.path(current!), 'drafts');
        const again = await t.launch(false); // noticed while opening
        expect(await again.scope().outbox.list()).toHaveLength(1);
        expect(t.disk.names()).toEqual([expect.not.stringMatching(current!)]);
      }
    });
  });
});

describe('a new phone', () => {
  it('shows what the old one shows, although its first download is cut off after every page', async () => {
    const server = new FakeServer();
    server.pageSize = 3;
    const removed = makeLetter({ body: 'deleted before' });
    const answer = { body: 'Über alles', stationery: 'cloud', answered_at: '2026-12-02T00:00:00Z' } as const;
    server.add(ANA, 'adult', [
      makeLetter({ favorite: true, opened_at: '2026-12-02T00:00:00Z' }), makeLetter({ archived: true }), removed, makeLetter({ later: true }),
      makeLetter({ kind: 'question', mine: true, answer, opened_at: '2026-12-03T00:00:00Z' }), ...Array.from({ length: 7 }, (_, i) => makeLetter({ body: `more ${i}` })),
    ]);
    server.drop(ANA, removed.id);
    const old = await openScope(server);
    await old.scope.sync();
    const fresh = await openScope(server);
    const sizes: number[] = [];
    const all = async (p: typeof old, query = '') => (await p.scope.find({}, { limit: 100, query })).items;
    for (let i = 1; i <= 4; i++) {
      const before = server.count('sync_letters');
      const release = server.hold('sync_letters');
      const run = fresh.scope.sync();
      await until(() => server.count('sync_letters') > before);
      server.failNext('sync_letters', 'offline');
      release();
      await run;
      sizes.push((await all(fresh)).length);
    }
    await fresh.scope.sync();
    expect(sizes).toEqual([2, 5, 8, 11]);
    expect(await all(old)).toHaveLength(11);
    expect(await all(fresh)).toEqual(await all(old));
    expect(await all(fresh, 'uber')).toHaveLength(1);
    expect(await fresh.scope.account()).toEqual(await old.scope.account());
  });

  it('downloading everything again makes the search text exactly as it was', async () => {
    const server = new FakeServer();
    const letters = Array.from({ length: 450 }, (_, i) => makeLetter({ body: `Straße ${i}`, favorite: i % 2 === 0 }));
    server.add(ANA, 'adult', letters);
    const p = await openScope(server);
    await p.scope.sync();
    const texts = () => p.raw.prepare('SELECT id, search_text, favorite FROM letters ORDER BY id').all();
    const before = texts();
    p.raw.exec(`UPDATE letters SET search_text = 'wrong'`);
    await putLetter(p.db, makeLetter({ body: 'unknown to the server' }));
    await writeSetting(p.db, 'cursor', 'gone');
    await p.scope.sync();
    expect(texts()).toEqual(before);
    expect(await readSetting(p.db, 'cursor')).toBe('450');
  });
});
