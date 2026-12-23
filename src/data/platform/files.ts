import * as SQLite from 'expo-sqlite';

import { UnreadableDatabaseError, type DatabaseFiles } from '../vault';
import { toDriver } from './sqliteDriver';

/**
 * iOS and Android. Without SQLCipher in the binary `PRAGMA key` does nothing and SQLite would write
 * plain text, so opening fails unless the cipher answers. There is no unencrypted fallback.
 */
export const databaseFiles: DatabaseFiles = {
  async open(name, key) {
    // A connection of our own also stays out of expo-sqlite's developer tools.
    const db = await SQLite.openDatabaseAsync(name, { useNewConnection: true });
    try {
      const cipher = await db.getFirstAsync<{ cipher_version: string }>('PRAGMA cipher_version');
      if (!cipher?.cipher_version) {
        throw new Error('SQLCipher is missing from this build, so local data would not be encrypted.');
      }
      await db.execAsync(`PRAGMA key = "x'${key}'"`);
      try {
        await db.getFirstAsync('SELECT count(*) FROM sqlite_master');
      } catch (error) {
        if (/not a database/i.test(String(error))) throw new UnreadableDatabaseError();
        throw error;
      }
      await db.execAsync('PRAGMA journal_mode = WAL; PRAGMA temp_store = MEMORY; PRAGMA secure_delete = ON;');
      return toDriver(db);
    } catch (error) {
      await db.closeAsync();
      throw error;
    }
  },

  async remove(name) {
    try {
      await SQLite.deleteDatabaseAsync(name);
    } catch (error) {
      if (!/not found/i.test(String(error))) throw error;
    }
  },
};
