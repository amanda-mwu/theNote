import { putLetter } from '@/data/letters';
import { MIGRATIONS, migrate } from '@/data/migrations';
import { readSetting } from '@/data/settings';
import { toMs } from '@/data/time';

import { ANA, FakeServer, STYLE, makeLetter, openDb, openScope, until } from './helpers';

let server: FakeServer;
beforeEach(() => {
  server = new FakeServer();
  server.add(ANA);
});

const ids = async (s: Awaited<ReturnType<typeof openScope>>) => (await s.scope.find({}, { limit: 1000 })).items.map((i) => i.letter.id);

it('reads every page and continues from the saved position', async () => {
  server.pageSize = 3;
  for (let i = 0; i < 8; i++) server.put(ANA, makeLetter());
  const s = await openScope(server);
  await s.scope.sync();
  expect(await ids(s)).toHaveLength(8);
  expect(server.count('sync_letters')).toBe(3);
  server.put(ANA, makeLetter());
  await s.scope.sync();
  expect(server.calls.at(-1)?.args.p_cursor).toBe('8');
  expect(await ids(s)).toHaveLength(9);
  expect(s.seen.status).toMatchObject({ syncing: false, error: null, lastSyncedAt: '2026-12-20T12:00:00.000Z' });
});

it('saves a page and its position together or not at all', async () => {
  server.put(ANA, makeLetter({ id: 'good' }));
  server.put(ANA, makeLetter({ id: 'bad', sent_at: 'not a time' }));
  const s = await openScope(server);
  await s.scope.sync();
  expect(s.seen.status?.error).toBe('unknown');
  expect(await ids(s)).toEqual([]);
  expect(await readSetting(s.db, 'cursor')).toBeNull();
});

it('keeps finished pages when a later one fails', async () => {
  server.pageSize = 1;
  server.put(ANA, makeLetter());
  server.put(ANA, makeLetter());
  const s = await openScope(server);
  const release = server.hold('sync_letters');
  const run = s.scope.sync();
  await until(() => server.count('sync_letters') === 1);
  server.failNext('sync_letters', 'offline');
  release();
  await run;
  expect(await ids(s)).toHaveLength(1);
  expect(await readSetting(s.db, 'cursor')).toBe('1');
  await s.scope.sync();
  expect(await ids(s)).toHaveLength(2);
});

it('never brings back a removed letter, whatever arrives late', async () => {
  const letter = makeLetter();
  server.put(ANA, letter);
  const s = await openScope(server);
  await s.scope.sync();
  server.drop(ANA, letter.id);
  await s.scope.sync();
  expect(await ids(s)).toEqual([]);
  await s.db.tx((sql) => putLetter(sql, letter));
  expect(await ids(s)).toEqual([]);
});

it('hides a deleted letter at once and for good', async () => {
  const letter = makeLetter();
  server.put(ANA, letter);
  const s = await openScope(server);
  await s.scope.sync();
  s.net.online = false;
  await s.scope.patch((o) => o.setLetterState(letter.id, { deleted: true }));
  expect(await ids(s)).toEqual([]);
  expect(await s.scope.letter(letter.id)).toBeNull();
  s.net.online = true;
  await s.scope.resume();
  expect(await ids(s)).toEqual([]);
  expect(s.raw.prepare('SELECT count(*) AS n FROM letters').get()).toEqual({ n: 0 });
});

it('starts again when the server no longer accepts the position', async () => {
  server.put(ANA, makeLetter());
  const s = await openScope(server);
  await s.scope.sync();
  s.raw.exec(`UPDATE settings SET value = '"gone"' WHERE key = 'cursor'`);
  await s.scope.sync();
  expect(await ids(s)).toHaveLength(1);
  expect(s.seen.status?.error).toBeNull();
});

it('runs once at a time; a fresh request gets a run of its own', async () => {
  const s = await openScope(server);
  const release = server.hold('sync_account');
  const [a, b] = [s.scope.sync(), s.scope.sync()];
  const [c, d] = [s.scope.sync({ fresh: true }), s.scope.sync({ fresh: true })];
  await until(() => server.count('sync_account') === 1);
  release();
  await Promise.all([a, b, c, d]);
  expect(server.count('sync_account')).toBe(2);
});

it('lets a letter go out between the pages of a long sync', async () => {
  const s = await openScope(server);
  await s.scope.sync();
  server.pageSize = 1;
  for (let i = 0; i < 6; i++) server.put(ANA, makeLetter());
  const run = s.scope.sync();
  await s.scope.sendLetter({ kind: 'note', connectionId: 'conn-ben', body: 'Hi', style: STYLE });
  const order = server.calls.map((c) => c.name);
  await run;
  expect(order.lastIndexOf('send_letter')).toBeLessThan(server.calls.map((c) => c.name).lastIndexOf('sync_letters'));
});

it('ignores replies that arrive after the account was closed', async () => {
  server.put(ANA, makeLetter());
  const s = await openScope(server);
  const release = server.hold('sync_letters');
  const run = s.scope.sync();
  await until(() => server.count('sync_letters') === 1);
  await s.scope.close();
  release();
  await run;
  expect(s.raw.prepare('SELECT count(*) AS n FROM letters').get()).toEqual({ n: 0 });
});

describe('database', () => {
  it('rolls back a failed transaction and carries on', async () => {
    const { db } = await openDb();
    const failed = db.tx(async (sql) => {
      await sql.run(`INSERT INTO removed (id) VALUES ('x')`);
      throw new Error('stop');
    });
    const after = db.all('SELECT id FROM removed');
    await expect(failed).rejects.toThrow('stop');
    expect(await after).toEqual([]);
  });

  it('applies only new migrations, each completely or not at all', async () => {
    const { db } = await openDb();
    await migrate(db, [...MIGRATIONS, ['CREATE TABLE extra (id TEXT)']]);
    await expect(migrate(db, [...MIGRATIONS, [''], ['CREATE TABLE half (id TEXT)', 'nonsense']])).rejects.toThrow();
    const names = (await db.all<{ name: string }>('SELECT name FROM sqlite_master')).map((r) => r.name);
    expect(names).toContain('extra');
    expect(names).not.toContain('half');
    await expect(migrate(db, MIGRATIONS)).rejects.toThrow('newer version');
  });

  it.each([
    ['2026-12-23T12:34:56+00:00', '2026-12-23T12:34:56.000Z'],
    ['2026-12-23T12:34:56.1+00:00', '2026-12-23T12:34:56.100Z'],
    ['2026-12-23T12:34:56.123456+00:00', '2026-12-23T12:34:56.123Z'],
    ['2026-12-23 12:34:56.123456+00', '2026-12-23T12:34:56.123Z'],
    ['2026-12-23T12:34:56Z', '2026-12-23T12:34:56.000Z'],
  ])('reads the timestamp %s', (text, iso) => {
    expect(new Date(toMs(text)).toISOString()).toBe(iso);
  });
});
