import { Db, type SqlDriver } from './db';
import { migrate } from './migrations';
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

const REGISTRY = 'thenote.accounts';
const keyName = (userId: string) => `thenote.dbkey.${userId}`;
const fileName = (userId: string) => `note-${userId}.db`;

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

  private async registry(): Promise<string[]> {
    const raw = await this.keys.get(REGISTRY);
    if (!raw) return [];
    try {
      const value: unknown = JSON.parse(raw);
      return Array.isArray(value) ? value.filter((id): id is string => typeof id === 'string') : [];
    } catch {
      return [];
    }
  }

  async has(userId: string): Promise<boolean> {
    return (await this.registry()).includes(userId) && (await this.keys.get(keyName(userId))) !== null;
  }

  open(userId: string): Promise<Db> {
    if (!/^[0-9a-f-]{36}$/.test(userId)) return Promise.reject(new Error('bad user id'));
    return this.queue.run(async () => {
      const known = await this.registry();
      if (!known.includes(userId)) await this.keys.set(REGISTRY, JSON.stringify([...known, userId]));
      try {
        return await this.openOnce(userId);
      } catch (error) {
        // Without its key the file is lost for good. Letters come back with the next sync.
        if (!(error instanceof UnreadableDatabaseError)) throw error;
        await this.keys.remove(keyName(userId));
        return this.openOnce(userId);
      }
    });
  }

  private async openOnce(userId: string): Promise<Db> {
    let key = await this.keys.get(keyName(userId));
    if (!key) {
      await this.files.remove(fileName(userId));
      key = this.randomKey();
      if (!/^[0-9a-f]{64}$/.test(key)) throw new Error('bad database key');
      await this.keys.set(keyName(userId), key);
    }
    const db = new Db(await this.files.open(fileName(userId), key));
    try {
      await migrate(db);
    } catch (error) {
      await db.close();
      throw error;
    }
    return db;
  }

  /** The key goes first: from that moment the file cannot be read, even if deleting it fails. */
  private async wipeOne(userId: string) {
    await this.keys.remove(keyName(userId));
    await this.files.remove(fileName(userId));
    const left = (await this.registry()).filter((id) => id !== userId);
    if (left.length > 0) await this.keys.set(REGISTRY, JSON.stringify(left));
    else await this.keys.remove(REGISTRY);
  }

  wipe(userId: string): Promise<void> {
    return this.queue.run(() => this.wipeOne(userId));
  }

  wipeAllExcept(userId: string | null): Promise<void> {
    return this.queue.run(async () => {
      for (const id of await this.registry()) if (id !== userId) await this.wipeOne(id);
    });
  }
}
