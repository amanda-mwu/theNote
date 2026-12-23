import type { StampId } from '@/domain/catalog';
import type { Account, AccountState } from '@/domain/types';

import type { Sql } from './db';

export interface ReminderSetting { enabled: boolean; hour: number; minute: number }

/** Everything kept in the `settings` table, with its type. */
export interface Settings {
  account: Account;
  cursor: string;
  state: AccountState;
  /** Oldest app the server still works with, as of its last answer. */
  minVersion: string;
  lastSyncedAt: string;
  reminder: ReminderSetting;
  /** A stamp unlocked by a letter, shown once even if the app was closed when it arrived. */
  newStamp: StampId;
}

export async function readSetting<K extends keyof Settings>(sql: Sql, key: K): Promise<Settings[K] | null> {
  const row = await sql.first<{ value: string }>('SELECT value FROM settings WHERE key = ?', [key]);
  return row ? (JSON.parse(row.value) as Settings[K]) : null;
}

export async function writeSetting<K extends keyof Settings>(sql: Sql, key: K, value: Settings[K] | null) {
  if (value === null) await sql.run('DELETE FROM settings WHERE key = ?', [key]);
  else {
    await sql.run('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value', [
      key, JSON.stringify(value),
    ]);
  }
}
