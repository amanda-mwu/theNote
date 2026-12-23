import { useEffect, useRef, useState } from 'react';

import { actions, draftSlot, useAccount, useDraft, type DraftContent } from '@/data';
import { STAMPS, type StampId } from '@/domain/catalog';
import type { LetterKind } from '@/domain/limits';
import type { Account, Connection, LetterStyle } from '@/domain/types';

let made = 0;
/** Every new letter gets its own draft, so starting one never replaces another. */
export const newDraftId = (kind: LetterKind) => `${draftSlot(kind)}:${Date.now().toString(36)}-${++made}`;

export const unlockedStamps = (account: Account): StampId[] => [
  ...STAMPS.filter((s) => s.givingDays === 0).map((s) => s.id),
  ...account.stamps.unlocked.map((s) => s.stamp),
];

/** What was picked for this letter, then what suits the person, then one's own favorites. */
export function resolveStyle(picked: Partial<LetterStyle>, account: Account, person: Connection | null): LetterStyle {
  const { stationery, envelope, stamp, seal } = account.preferences;
  const wanted = picked.stamp ?? stamp;
  return {
    stationery: picked.stationery ?? person?.stationery ?? stationery,
    envelope: picked.envelope ?? envelope,
    stamp: unlockedStamps(account).includes(wanted) ? wanted : 'heart',
    seal: picked.seal ?? seal,
  };
}

/** An idea never replaces words that are already there. */
export function addPrompt(body: string, prompt: string): string {
  return body.trim() === '' ? prompt : `${body.trimEnd()}\n\n${prompt}`;
}

export interface LetterDraft {
  kind: LetterKind;
  connectionId: string | null;
  body: string;
  style: Partial<LetterStyle>;
}

/** One letter being written. Every change is saved on this device by itself. */
export function useCompose(initialId: string, initial: LetterDraft) {
  const account = useAccount();
  const [id, setId] = useState(initialId);
  const [draft, setDraft] = useState(initial);
  const { save } = useDraft(id);
  const content = (next: LetterDraft): DraftContent => ({ ...next, letterId: null });

  const change = (patch: Partial<Omit<LetterDraft, 'kind'>>) => {
    const next = { ...draft, ...patch };
    setDraft(next);
    save(content(next));
  };

  // The kind is part of a draft's id, so changing it moves the text to a new draft.
  const moved = useRef<LetterDraft | null>(null);
  const setKind = (kind: LetterKind) => {
    if (kind === draft.kind) return;
    const next = { ...draft, kind };
    moved.current = next;
    setDraft(next);
    setId(newDraftId(kind));
    void actions.deleteDraft(id).catch(() => undefined);
  };
  useEffect(() => {
    if (moved.current) save(content(moved.current));
    moved.current = null;
  }, [id, save]);

  const person = account?.connections.find((c) => c.id === draft.connectionId) ?? null;
  return { id, draft, person, change, setKind, keep: () => save(content(draft)) };
}
