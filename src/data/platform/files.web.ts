import * as SQLite from 'expo-sqlite';

import type { DatabaseFiles } from '../vault';
import { toDriver } from './sqliteDriver';
import { assertWeb } from './webOnly';

assertWeb();

/** Development preview only: kept in memory, so nothing is left in the browser. */
export const databaseFiles: DatabaseFiles = {
  open: async () => toDriver(await SQLite.openDatabaseAsync(':memory:', { useNewConnection: true })),
  remove: async () => undefined,
};
