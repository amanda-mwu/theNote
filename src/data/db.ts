import { Mutex } from './mutex';

export type SqlValue = string | number | null;

/** The few SQLite calls the app needs. Implemented per platform and by the tests. */
export interface SqlDriver {
  exec(sql: string): Promise<void>;
  run(sql: string, params: SqlValue[]): Promise<{ changes: number }>;
  all<T>(sql: string, params: SqlValue[]): Promise<T[]>;
  close(): Promise<void>;
}

export interface Sql {
  run(sql: string, params?: SqlValue[]): Promise<{ changes: number }>;
  all<T>(sql: string, params?: SqlValue[]): Promise<T[]>;
  first<T>(sql: string, params?: SqlValue[]): Promise<T | null>;
}

/** Thrown when work finishes after its account was signed out or switched. */
export class ClosedError extends Error {
  constructor() {
    super('database closed');
    this.name = 'ClosedError';
  }
}

/** SQLite says that the file itself is broken. "Disk full" or "busy" are something else. */
export const isDamage = (error: unknown) =>
  /disk image is malformed|malformed database schema|not a database/i.test(String(error));

/**
 * One connection, one operation at a time. A transaction holds the connection until it ends, so
 * nothing else can slip into it. expo-sqlite's `withExclusiveTransactionAsync` is not used because
 * it opens a second connection, which would not have the encryption key.
 *
 * Inside `tx` use only the `Sql` passed in, and never wait for the network.
 */
export class Db implements Sql {
  private readonly queue = new Mutex();
  private closed = false;
  private readonly raw: Sql;
  /** Called when the file turns out to be damaged while it is in use. */
  onDamage: () => void = () => undefined;

  constructor(private readonly driver: SqlDriver) {
    this.raw = {
      run: (sql, params = []) => driver.run(sql, params),
      all: (sql, params = []) => driver.all(sql, params),
      first: async <T>(sql: string, params: SqlValue[] = []) => (await driver.all<T>(sql, params))[0] ?? null,
    };
  }

  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    if (this.closed) return Promise.reject(new ClosedError());
    return this.queue.run(task).catch((error: unknown) => {
      if (isDamage(error)) this.onDamage();
      throw error;
    });
  }

  run(sql: string, params?: SqlValue[]) {
    return this.enqueue(() => this.raw.run(sql, params));
  }
  all<T>(sql: string, params?: SqlValue[]) {
    return this.enqueue(() => this.raw.all<T>(sql, params));
  }
  first<T>(sql: string, params?: SqlValue[]) {
    return this.enqueue(() => this.raw.first<T>(sql, params));
  }

  tx<T>(task: (sql: Sql) => Promise<T>): Promise<T> {
    return this.enqueue(async () => {
      await this.driver.exec('BEGIN IMMEDIATE');
      try {
        const result = await task(this.raw);
        await this.driver.exec('COMMIT');
        return result;
      } catch (error) {
        // SQLite may already have rolled back; the first error is the useful one.
        await this.driver.exec('ROLLBACK').catch(() => undefined);
        throw error;
      }
    });
  }

  /** Refuses new work at once, lets what is queued finish, then closes. Safe to repeat. */
  async close(): Promise<void> {
    if (this.closed) return this.queue.run(async () => undefined);
    this.closed = true;
    await this.queue.run(() => this.driver.close());
  }
}
