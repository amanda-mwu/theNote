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

  private async list(name: typeof REGISTRY | typeof WIPING): Promise<string[]> {
    const raw = await this.keys.get(name);
    if (!raw) return [];
    try {
      const value: unknown = JSON.parse(raw);
      return Array.isArray(value) ? value.filter((id): id is string => typeof id === 'string') : [];
    } catch {
      return [];
    }
  }

  private async setListed(name: typeof REGISTRY | typeof WIPING, userId: string, listed: boolean): Promise<void> {
    const ids = await this.list(name);
    if (ids.includes(userId) === listed) return;
    const next = listed ? [...ids, userId] : ids.filter((id) => id !== userId);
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

  /**
   * The key goes first: from that moment the file cannot be read, even if deleting it fails. Every
   * step is tried whatever happens to the others. The account stays listed until all have worked.
   */
  private async wipeOne(userId: string) {
    let failures = 0;
    const attempt = (step: () => Promise<void>) => step().catch(() => void failures++);
    await attempt(() => this.setListed(WIPING, userId, true));
    await attempt(() => this.keys.remove(keyName(userId)));
    await attempt(() => this.files.remove(fileName(userId)));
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
