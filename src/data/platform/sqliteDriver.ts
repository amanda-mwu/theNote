import type { SQLiteDatabase } from 'expo-sqlite';

import type { SqlDriver } from '../db';

export const toDriver = (db: SQLiteDatabase): SqlDriver => ({
  exec: (sql) => db.execAsync(sql),
  run: async (sql, params) => ({ changes: (await db.runAsync(sql, params)).changes }),
  all: (sql, params) => db.getAllAsync(sql, params),
  close: () => db.closeAsync(),
});
