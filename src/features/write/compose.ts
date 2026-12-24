import { useState } from 'react';

import { actions, draftSlot, useAccount, useDraft, type DraftContent } from '@/data';
import type { LetterKind } from '@/domain/limits';
import { stampFor } from '@/domain/stamps';
import type { ChosenStyle, Connection, LetterStyle, Preferences } from '@/domain/types';

let made = 0;
/** Every new letter gets its own draft, so starting one never replaces another. */
export const newDraftId = (kind: LetterKind) => `${draftSlot(kind)}:${Date.now().toString(36)}-${++made}`;

/**
 * What was picked for this letter, then what suits the person, then one's own usual look. The stamp follows from the
 * draft and its paper.
 */
export function resolveStyle(picked: Partial<ChosenStyle>, preferences: Preferences, person: Connection | null, draftId: string): LetterStyle {
  const stationery = picked.stationery ?? person?.stationery ?? preferences.stationery;
  return {
    stationery,
    envelope: picked.envelope ?? preferences.envelope,
    stamp: stampFor(draftId, stationery),
    seal: picked.seal ?? preferences.seal,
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
  style: Partial<ChosenStyle>;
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
  const setKind = (kind: LetterKind) => {
    if (kind === draft.kind) return;
    const next = { ...draft, kind };
    const to = newDraftId(kind);
    setDraft(next);
    setId(to);
    // If this fails the text is saved again by itself, with the next autosave.
    void actions.moveDraft(id, to, content(next)).catch(() => undefined);
  };

  const person = account?.connections.find((c) => c.id === draft.connectionId) ?? null;
  return { id, draft, person, change, setKind, keep: () => save(content(draft)) };
}
