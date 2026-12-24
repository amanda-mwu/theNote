import type { LetterKind } from '@/domain/limits';
import type { ChosenStyle } from '@/domain/types';

import type { Sql } from './db';
import { toIso } from './time';

export interface DraftContent {
  kind: LetterKind | 'answer';
  /** Chosen person, for notes and questions. */
  connectionId: string | null;
  /** The question being answered, for answers. */
  letterId: string | null;
  body: string;
  style: Partial<ChosenStyle>;
}
export interface Draft extends DraftContent { id: string; updatedAt: string }

interface Row {
  id: string; kind: string; connection_id: string | null; letter_id: string | null; body: string; style: string;
  updated_at: number;
}
const toDraft = (row: Row): Draft => ({
  id: row.id,
  kind: row.kind as Draft['kind'],
  connectionId: row.connection_id,
  letterId: row.letter_id,
  body: row.body,
  style: JSON.parse(row.style) as Partial<ChosenStyle>,
  updatedAt: toIso(row.updated_at),
});

/** The draft a compose screen opens by default: one per kind, and one per question answered. */
export const draftSlot = (kind: DraftContent['kind'], letterId?: string | null) =>
  kind === 'answer' ? `answer:${letterId}` : kind;

export async function getDraft(sql: Sql, id: string): Promise<Draft | null> {
  const row = await sql.first<Row>('SELECT * FROM drafts WHERE id = ?', [id]);
  return row && toDraft(row);
}

export async function listDrafts(sql: Sql): Promise<Draft[]> {
  return (await sql.all<Row>('SELECT * FROM drafts ORDER BY updated_at DESC, id')).map(toDraft);
}

/** A draft without text is not worth keeping. */
export async function putDraft(sql: Sql, id: string, draft: DraftContent, now: number): Promise<void> {
  if (draft.body.trim() === '') return removeDraft(sql, id);
  await sql.run(
    `INSERT INTO drafts (id, kind, connection_id, letter_id, body, style, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (id) DO UPDATE SET connection_id = excluded.connection_id, body = excluded.body,
       style = excluded.style, updated_at = excluded.updated_at`,
    [id, draft.kind, draft.connectionId, draft.letterId, draft.body, JSON.stringify(draft.style), now],
  );
}

export async function removeDraft(sql: Sql, id: string): Promise<void> {
  await sql.run('DELETE FROM drafts WHERE id = ?', [id]);
}

/**
 * Saves text coming back from the outbox without replacing something already being written. A question has
 * one answer and so one draft: there the text goes below what was written meanwhile.
 */
export async function restoreDraft(sql: Sql, draft: DraftContent, now: number, uuid: () => string): Promise<string> {
  const slot = draftSlot(draft.kind, draft.letterId);
  const written = await getDraft(sql, slot);
  if (written && draft.kind === 'answer') {
    const body = written.body.includes(draft.body) ? written.body : `${written.body.trimEnd()}\n\n${draft.body}`;
    await putDraft(sql, slot, { ...written, body }, now);
    return slot;
  }
  const id = written ? `${slot}:${uuid()}` : slot;
  await putDraft(sql, id, draft, now);
  return id;
}

/** Waits for a pause in typing before saving; `flush` saves at once (the app is going away). */
export class Autosave {
  private readonly pending = new Map<string, { content: DraftContent; timer: ReturnType<typeof setTimeout> }>();
  constructor(
    private readonly save: (id: string, content: DraftContent) => Promise<void>,
    private readonly delayMs = 400,
  ) {}

  put(id: string, content: DraftContent) {
    this.drop(id);
    const timer = setTimeout(() => void this.flush(id), this.delayMs);
    this.pending.set(id, { content, timer });
  }

  peek(id: string): DraftContent | null {
    return this.pending.get(id)?.content ?? null;
  }

  drop(id?: string) {
    for (const [key, item] of [...this.pending]) {
      if (id !== undefined && key !== id) continue;
      clearTimeout(item.timer);
      this.pending.delete(key);
    }
  }

  async flush(id?: string): Promise<void> {
    const due = [...this.pending].filter(([key]) => id === undefined || key === id);
    if (due.length === 0) return;
    this.drop(id);
    await Promise.all(due.map(([key, item]) => this.save(key, item.content)));
  }
}
