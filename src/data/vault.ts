import { Db, isDamage, type SqlDriver, type SqlValue } from './db';
import { MIGRATIONS, migrate, newerVersion } from './migrations';
import { Mutex } from './mutex';
import type { KeyValue } from './secureStore';

/** Opens and deletes database files. Native builds must refuse to open without encryption. */
export interface DatabaseFiles {
  /** Throws `UnreadableDatabaseError` when the key does not fit the file. */
  open(name: string, key: string): Promise<SqlDriver>;
  /** Deletes the file and its side files; succeeds when there is nothing to delete. */
  remove(name: string): Promise<void>;
}

export class UnreadableDatabaseError extends Error {
  constructor() {
    super('database cannot be read with this key');
    this.name = 'UnreadableDatabaseError';
  }
}

/** Something could not be deleted. Everything else was, and the rest is tried again at the next launch. */
export class WipeError extends Error {
  constructor(readonly failures: number) {
    super(`${failures} step(s) of a wipe failed`);
    this.name = 'WipeError';
  }
}

const REGISTRY = 'thenote.accounts';
/** Accounts whose wipe has begun. They are never opened again before it is complete. */
const WIPING = 'thenote.wiping';
/** Files (`mark`) that turned out to be damaged. The one in use is replaced when it is next opened; another is deleted. */
const DAMAGED = 'thenote.damaged';
type ListName = typeof REGISTRY | typeof WIPING | typeof DAMAGED;
const keyName = (userId: string) => `thenote.dbkey.${userId}`;
/** There are two names for an account's file, so that a new one can be made while the old one is still there. */
type Slot = 'a' | 'b';
const SLOTS = ['a', 'b'] as const;
const other = (slot: Slot): Slot => (slot === 'a' ? 'b' : 'a');
interface Place { key: string; slot: Slot }
const fileName = (userId: string, slot: Slot) => `note-${userId}${slot === 'b' ? '-b' : ''}.db`;
const mark = (userId: string, slot: Slot) => (slot === 'b' ? `${userId}.b` : userId);

/** What only this device has; the server has the rest. An account cannot open without these tables. */
const LOCAL_ONLY = { drafts: '', outbox: '', settings: ` WHERE key IN ('reminder', 'mailboxColor')` };

const unusable = (error: unknown) => error instanceof UnreadableDatabaseError || isDamage(error);

/**
 * One encrypted database per account. The list of accounts with data on this device lives in secure
 * storage and is written before a file is made, so a wipe interrupted half way is finished at the
 * next launch.
 */
export class Vault {
  private readonly queue = new Mutex();
  constructor(
    private readonly keys: KeyValue,
    private readonly files: DatabaseFiles,
    private readonly randomKey: () => string,
  ) {}

  private async list(name: ListName): Promise<string[]> {
    const raw = await this.keys.get(name);
    if (!raw) return [];
    try {
      const value: unknown = JSON.parse(raw);
      return Array.isArray(value) ? value.filter((id): id is string => typeof id === 'string') : [];
    } catch {
      return [];
    }
  }

  private async setListed(name: ListName, entry: string, listed: boolean): Promise<void> {
    const ids = await this.list(name);
    if (ids.includes(entry) === listed) return;
    const next = listed ? [...ids, entry] : ids.filter((id) => id !== entry);
    await (next.length > 0 ? this.keys.set(name, JSON.stringify(next)) : this.keys.remove(name));
  }

  async has(userId: string): Promise<boolean> {
    if ((await this.list(WIPING)).includes(userId)) return false;
    return (await this.list(REGISTRY)).includes(userId) && (await this.keys.get(keyName(userId))) !== null;
  }

  open(userId: string): Promise<Db> {
    if (!/^[0-9a-f-]{36}$/.test(userId)) return Promise.reject(new Error('bad user id'));
    return this.queue.run(async () => {
      if ((await this.list(WIPING)).includes(userId)) await this.wipeOne(userId);
      await this.setListed(REGISTRY, userId, true);
      const place = await this.place(userId);
      if (!place) return this.openAt(userId, await this.begin(userId));
      // Left over from a repair that made the file used now.
      await this.discard(userId, other(place.slot)).catch(() => undefined);
      if (!(await this.list(DAMAGED)).includes(mark(userId, place.slot))) {
        try {
          return await this.openAt(userId, place);
        } catch (error) {
          if (!unusable(error)) throw error;
        }
      }
      const next = await this.replace(userId, place);
      await this.discard(userId, place.slot).catch(() => undefined); // or at the next launch
      return this.openAt(userId, next);
    });
  }

  /** Which file is used, and its key. Null when there is none yet or the key is lost. */
  private async place(userId: string): Promise<Place | null> {
    const [, key, slot] = /^([0-9a-f]{64})(\.b)?$/.exec((await this.keys.get(keyName(userId))) ?? '') ?? [];
    return key ? { key, slot: slot ? 'b' : 'a' } : null;
  }

  private newKey(): string {
    const key = this.randomKey();
    if (!/^[0-9a-f]{64}$/.test(key)) throw new Error('bad database key');
    return key;
  }

  /** The first file. Without its key an older one is of no use to anybody. */
  private async begin(userId: string): Promise<Place> {
    for (const slot of SLOTS) await this.discard(userId, slot, true);
    const place: Place = { key: this.newKey(), slot: 'a' };
    await this.keys.set(keyName(userId), place.key);
    return place;
  }

  /** Deletes a file that is not in use. Only a repair leaves one, and it marks it first, so usually there is none. */
  private async discard(userId: string, slot: Slot, always = false): Promise<void> {
    const marked = (await this.list(DAMAGED)).includes(mark(userId, slot));
    if (marked || always) await this.files.remove(fileName(userId, slot));
    if (marked) await this.setListed(DAMAGED, mark(userId, slot), false);
  }

  /**
   * A new file in place of a damaged one. Letters come back with the next sync; what only this device has is copied.
   * The old file stays in use until the new one is complete. Then one write to secure storage, which names both the
   * file and its key, changes over. If anything fails or the app is ended before that, the next launch starts again.
   */
  private async replace(userId: string, old: Place): Promise<Place> {
    const next: Place = { key: this.newKey(), slot: other(old.slot) };
    const [name, oldName] = [fileName(userId, next.slot), fileName(userId, old.slot)];
    await this.setListed(DAMAGED, mark(userId, old.slot), true);
    // Before any reading: a newer version of the app may have more to save than this one knows of.
    const [row] = await this.salvage<{ user_version: number }>(oldName, old.key, 'PRAGMA user_version');
    if ((row?.user_version ?? 0) > MIGRATIONS.length) throw newerVersion();
    await this.discard(userId, next.slot, true); // an earlier repair that was not finished
    const db = new Db(await this.files.open(name, next.key));
    try {
      await migrate(db);
      await db.tx(async (sql) => {
        // Opened again for each table: SQLCipher refuses everything after the first damaged page.
        for (const [table, condition] of Object.entries(LOCAL_ONLY)) {
          const rows = await this.salvage<Record<string, SqlValue>>(oldName, old.key, `SELECT * FROM ${table}${condition}`);
          for (const values of rows) {
            const columns = Object.keys(values);
            await sql.run(`INSERT INTO ${table} (${columns.join()}) VALUES (${columns.map(() => '?').join()})`, Object.values(values));
          }
        }
      });
    } finally {
      await db.close();
    }
    await this.keys.set(keyName(userId), next.slot === 'b' ? `${next.key}.b` : next.key);
    return next;
  }

  /** Nothing when the damage is there or the table does not exist. Any other failure ends the repair for now. */
  private async salvage<T>(name: string, key: string, sql: string): Promise<T[]> {
    try {
      const driver = await this.files.open(name, key);
      try {
        return await driver.all<T>(sql, []);
      } finally {
        await driver.close();
      }
    } catch (error) {
      if (unusable(error) || /no such table/i.test(String(error))) return [];
      throw error;
    }
  }

  private async openAt(userId: string, { key, slot }: Place): Promise<Db> {
    const db = new Db(await this.files.open(fileName(userId, slot), key));
    try {
      await migrate(db);
      for (const table of Object.keys(LOCAL_ONLY)) await db.all(`SELECT * FROM ${table}`);
    } catch (error) {
      await db.close();
      throw error;
    }
    const noticed = async () => {
      // Not when the account was signed out or the file replaced since.
      if ((await this.place(userId))?.key === key) await this.setListed(DAMAGED, mark(userId, slot), true);
    };
    db.onDamage = () => void this.queue.run(noticed).catch(() => undefined);
    return db;
  }

  /**
   * The key goes first: from that moment the file cannot be read, even if deleting it fails. Every
   * step is tried whatever happens to the others. The account stays listed until all have worked.
   */
  private async wipeOne(userId: string) {
    let failures = 0;
    const attempt = (step: () => Promise<void>) => step().catch(() => void failures++);
    await attempt(() => this.setListed(WIPING, userId, true));
    await attempt(() => this.keys.remove(keyName(userId)));
    for (const slot of SLOTS) {
      await attempt(() => this.files.remove(fileName(userId, slot)));
      await attempt(() => this.setListed(DAMAGED, mark(userId, slot), false));
    }
    if (failures === 0) await attempt(() => this.setListed(REGISTRY, userId, false));
    if (failures === 0) await attempt(() => this.setListed(WIPING, userId, false));
    if (failures > 0) throw new WipeError(failures);
  }

  /** Throws `WipeError` after trying everything. */
  wipe(userId: string): Promise<void> {
    return this.queue.run(() => this.wipeOne(userId));
  }

  /** Also completes an earlier wipe of `userId` itself. Throws `WipeError` after trying every account. */
  wipeAllExcept(userId: string | null): Promise<void> {
    return this.queue.run(async () => {
      const wiping = await this.list(WIPING);
      const ids = new Set([...wiping, ...(await this.list(REGISTRY)).filter((id) => id !== userId)]);
      let failures = 0;
      for (const id of ids) {
        await this.wipeOne(id).catch((error: unknown) => (failures += error instanceof WipeError ? error.failures : 1));
      }
      if (failures > 0) throw new WipeError(failures);
    });
  }
}
