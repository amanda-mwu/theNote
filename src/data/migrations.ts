import type { Db } from './db';

/** Append only. `PRAGMA user_version` holds the number of entries already applied. */
export const MIGRATIONS: string[][] = [
  [
    `CREATE TABLE letters (
      id TEXT PRIMARY KEY NOT NULL,
      kind TEXT NOT NULL,
      mine INTEGER NOT NULL,
      other_id TEXT NOT NULL,
      body TEXT NOT NULL,
      stationery TEXT NOT NULL,
      envelope TEXT NOT NULL,
      stamp TEXT NOT NULL,
      seal TEXT NOT NULL,
      sent_ms INTEGER NOT NULL,
      answer_body TEXT,
      answer_stationery TEXT,
      answered_at TEXT,
      opened_at TEXT,
      favorite INTEGER NOT NULL,
      archived INTEGER NOT NULL,
      later INTEGER NOT NULL,
      search_text TEXT NOT NULL
    )`,
    `CREATE INDEX letters_by_date ON letters (sent_ms DESC, id DESC)`,
    `CREATE INDEX letters_by_person ON letters (other_id, sent_ms DESC, id DESC)`,
    // Letters that were removed never come back, whatever order responses arrive in.
    `CREATE TABLE removed (id TEXT PRIMARY KEY NOT NULL) WITHOUT ROWID`,
    // One row per value: account snapshot, sync cursor, account state, reminder and so on.
    `CREATE TABLE settings (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL) WITHOUT ROWID`,
    `CREATE TABLE drafts (
      id TEXT PRIMARY KEY NOT NULL,
      kind TEXT NOT NULL,
      connection_id TEXT,
      letter_id TEXT,
      body TEXT NOT NULL,
      style TEXT NOT NULL,
      updated_at INTEGER NOT NULL
    ) WITHOUT ROWID`,
    `CREATE TABLE outbox (
      seq INTEGER PRIMARY KEY AUTOINCREMENT,
      id TEXT NOT NULL UNIQUE,
      kind TEXT NOT NULL,
      target TEXT NOT NULL,
      payload TEXT NOT NULL,
      status TEXT NOT NULL,
      live INTEGER NOT NULL DEFAULT 0,
      rev INTEGER NOT NULL DEFAULT 1,
      attempts INTEGER NOT NULL DEFAULT 0,
      next_at INTEGER NOT NULL DEFAULT 0,
      maybe_sent INTEGER NOT NULL DEFAULT 0,
      error TEXT,
      created_at INTEGER NOT NULL
    )`,
    // What the person sees: the server's values with unsent changes on top.
    `CREATE VIEW letters_now AS
      SELECT l.id, l.kind, l.mine, l.other_id, l.body, l.stationery, l.envelope, l.stamp, l.seal, l.sent_ms,
        l.answer_body, l.answer_stationery, l.answered_at, l.search_text,
        coalesce(l.opened_at, json_extract(s.payload, '$.opened_at')) AS opened_at,
        coalesce(json_extract(s.payload, '$.favorite'), l.favorite) AS favorite,
        coalesce(json_extract(s.payload, '$.archived'), l.archived) AS archived,
        coalesce(json_extract(s.payload, '$.later'), l.later) AS later,
        a.status AS answer_status
      FROM letters l
      LEFT JOIN outbox s ON s.id = 'state:' || l.id
      LEFT JOIN outbox a ON a.id = 'answer:' || l.id
      WHERE coalesce(json_extract(s.payload, '$.deleted'), 0) = 0`,
  ],
  // Who a letter is for, by user id: connection ids change when two people connect again.
  ['ALTER TABLE outbox ADD COLUMN person TEXT'],
  // Stamps are neither collected nor picked any more. A letter that was refused for its stamp can go out; it keeps the stamp.
  [
    `UPDATE outbox SET error = 'unknown' WHERE error = 'stamp_locked'`,
    `UPDATE outbox SET payload = json_remove(payload, '$.stamp') WHERE kind = 'preferences'`,
    `DELETE FROM outbox WHERE kind = 'preferences' AND payload = '{}'`,
    `DELETE FROM settings WHERE key = 'newStamp'`,
    `UPDATE settings SET value = json_remove(value, '$.stamps', '$.preferences.stamp') WHERE key = 'account'`,
  ],
];

export const newerVersion = () => new Error('This database was made by a newer version of the app.');

export async function migrate(db: Db, steps = MIGRATIONS): Promise<void> {
  const row = await db.first<{ user_version: number }>('PRAGMA user_version');
  const version = row?.user_version ?? 0;
  if (version > steps.length) throw newerVersion();
  for (let i = version; i < steps.length; i++) {
    await db.tx(async (sql) => {
      for (const statement of steps[i]!) await sql.run(statement);
      await sql.run(`PRAGMA user_version = ${i + 1}`);
    });
  }
}
