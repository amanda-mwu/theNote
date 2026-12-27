import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useStore } from 'zustand';
import { useShallow } from 'zustand/react/shallow';

import type { DraftContent } from '@/data/drafts';
import type { LetterFilters, LocalLetter, PageCursor, SearchHit } from '@/data/letters';
import { ignoreClosed, type AccountScope, type Topic } from '@/data/scope';
import { readSetting } from '@/data/settings';
import type { MailboxColorId } from '@/domain/catalog';
import { isMailboxColor, MAILBOX_COLOR_DEFAULT, NOTHING_UNOPENED, type Unopened } from '@/domain/mailbox';
import type { Account, Connection } from '@/domain/types';

import { app, startApp } from './app';
import type { AppState } from './runtime';

const useApp = <T>(select: (state: AppState) => T): T => useStore(app().store, select);

/** Mount once in the root layout. */
export function useAppStart(): void {
  useEffect(() => startApp(), []);
}

/**
 * Reads from the open account and reads again when one of `topics` changes. The result belongs to
 * the account it was read from: after a switch it is `undefined` until the new account answered.
 */
function useLocal<T>(topics: Topic[], key: string, read: (scope: AccountScope) => Promise<T>): T | undefined {
  const scope = useApp((s) => s.scope);
  const revision = useApp((s) => topics.map((topic) => s.revisions[topic]).join());
  const [result, setResult] = useState<{ scope: AccountScope; key: string; data: T }>();
  const reader = useRef(read);
  useEffect(() => {
    reader.current = read;
  });
  useEffect(() => {
    if (!scope) return;
    let current = true;
    reader.current(scope).then((data) => current && setResult({ scope, key, data }), ignoreClosed);
    return () => {
      current = false;
    };
  }, [scope, revision, key]);
  return result && result.scope === scope && result.key === key ? result.data : undefined;
}

// ---- Account ----

/** Where the app is: which screen group to show. */
export const useSession = () => useApp(useShallow((s) => ({ ...s.session, needsTerms: s.needsTerms })));

/** The answer to the age question, if it was given in this session or is locked on this device. */
export const useAge = () => useApp((s) => s.age);

/** Snapshot with unsent changes applied. Null unless the session is `ready`. */
export const useAccount = (): Account | null => useApp((s) => s.account);
export const usePreferences = () => useApp((s) => s.account?.preferences ?? null);
export const useSyncStatus = () => useApp(useShallow((s) => ({ ...s.sync, online: s.online })));

/** Nickname if there is one, otherwise the name the person chose. */
export const personName = (person: Pick<Connection, 'nickname' | 'display_name'>) =>
  person.nickname || person.display_name;

/** Someone the account is or was connected with, by user id (`letter.other_id`). */
export const usePerson = (userId: string | null): Connection | null =>
  useApp((s) => s.account?.connections.find((c) => c.user_id === userId) ?? null);

// ---- Letters ----

export interface LetterList {
  /** Undefined while loading for the first time. */
  items: SearchHit[] | undefined;
  hasMore: boolean;
  loadMore: () => void;
}

export interface GroupedList extends LetterList {
  /** Puts letters that were opened meanwhile among the others. Call it when the person comes to the list anew. */
  regroup: () => void;
}

const PAGE = 30;

/**
 * Pages of letters. When something changes, everything loaded so far is read again from the top, so
 * nothing is missing or shown twice. `first` puts what is still sealed before the rest: letters, or answers except those of some people.
 */
function useLetterPages(filters: LetterFilters, query = '', first?: 'letters' | { answersExcept: string[] }): GroupedList {
  const scope = useApp((s) => s.scope);
  const revision = useApp((s) => `${s.revisions.letters}.${query.trim() ? s.revisions.account : 0}`);
  const sealedFirst = first !== undefined;
  const answersExcept = typeof first === 'object' ? JSON.stringify(first.answersExcept) : undefined;
  const key = JSON.stringify([filters, query, answersExcept]);
  const [list, setList] = useState<{ scope: AccountScope; key: string; items: SearchHit[]; next: PageCursor | null }>();
  const shown = list && list.scope === scope && list.key === key ? list : undefined;
  const [visit, setVisit] = useState(0);
  /** Letters shown as sealed since the last `regroup`: they stay where they are when they are opened. */
  const top = useRef(new Set<string>());
  const order = useCallback(() => ({
    ...(sealedFirst ? { sealedFirst: [...top.current] } : {}),
    ...(answersExcept ? { answersExcept: JSON.parse(answersExcept) as string[] } : {}),
  }), [sealedFirst, answersExcept]);
  const remember = (items: SearchHit[]) => {
    for (const hit of items) if (hit.top) top.current.add(hit.letter.id);
  };
  const latest = useRef(shown);
  const loading = useRef(false);
  useEffect(() => {
    latest.current = shown;
  });

  useEffect(() => {
    if (!scope) return;
    let current = true;
    const [wanted, text] = JSON.parse(key) as [LetterFilters, string];
    const limit = Math.max(PAGE, latest.current?.items.length ?? 0);
    scope.find(wanted, { query: text, limit, ...order() }).then(
      (page) => {
        if (!current) return;
        remember(page.items);
        setList({ scope, key, ...page });
      },
      ignoreClosed,
    );
    return () => {
      current = false;
    };
  }, [scope, key, revision, visit, order]);

  const loadMore = useCallback(() => {
    const from = latest.current;
    if (!from?.next || loading.current) return;
    loading.current = true;
    const [wanted, text] = JSON.parse(from.key) as [LetterFilters, string];
    from.scope
      .find(wanted, { query: text, after: from.next, limit: PAGE, ...order() })
      .then(
        // Dropped if the list was read again meanwhile; scrolling asks once more.
        (page) => {
          remember(page.items);
          setList((now) => (now === from ? { ...from, items: [...from.items, ...page.items], next: page.next } : now));
        },
        ignoreClosed,
      )
      .finally(() => {
        loading.current = false;
      });
  }, [order]);

  const regroup = useCallback(() => {
    top.current.clear();
    setVisit((n) => n + 1);
  }, []);

  return { items: shown?.items, hasMore: Boolean(shown?.next), loadMore, regroup };
}

/** Received notes that were not put away. Sealed ones first (`hit.top`); one that is opened now keeps its place until `regroup`. */
export const useNotes = (people: Pick<LetterFilters, 'personId' | 'onlyPeople' | 'exceptPeople'> = {}): GroupedList =>
  useLetterPages({ kind: 'note', direction: 'received', archived: false, ...people }, '', 'letters');

export type QuestionTab = 'toAnswer' | 'asked' | 'answered';
const QUESTION_TABS: Record<QuestionTab, LetterFilters> = {
  toAnswer: { direction: 'received', answered: false, archived: false },
  asked: { direction: 'sent', answered: false, archived: false },
  // Also a question that was put away, until its answer was looked at.
  answered: { answered: true, current: true },
};
/**
 * `letter.answerStatus` is set while your answer waits in the outbox. Under "answered", answers that were not looked at come first (`hit.top`),
 * except those of `hushed` people; one that is opened now keeps its place until `regroup`.
 */
export const useQuestions = (tab: QuestionTab, hushed: string[] = []): GroupedList =>
  useLetterPages({ kind: 'question', ...QUESTION_TABS[tab] }, '', tab === 'answered' ? { answersExcept: hushed } : undefined);

/** Whether a note, a question or an answer was not opened yet. From the phone's own database: it asks the server for nothing. */
export const useUnopened = (exceptPeople: string[]): Unopened =>
  useLocal(['letters'], JSON.stringify(exceptPeople), (scope) => scope.unopened(exceptPeople)) ?? NOTHING_UNOPENED;

/**
 * Everything, archived or not, with search. `items[].ranges` are the matches to highlight; use
 * `matchRanges(name, searchTerms(query))` for names.
 */
export const useArchive = (query: string, filters: LetterFilters = {}): LetterList => useLetterPages(filters, query);

/** Undefined while loading, null when it does not exist (any more). */
export const useLetter = (id: string): LocalLetter | null | undefined =>
  useLocal(['letters'], id, (scope) => scope.letter(id));

// ---- Writing ----

export const useDrafts = () => useLocal(['drafts'], '', (scope) => scope.drafts());

/** Notes, questions, answers and settings that the server does not have yet. */
export const useOutbox = () => useLocal(['outbox'], '', (scope) => scope.outbox.list());

/**
 * One draft with autosave. `id` is `draftSlot(kind, questionId)` for a new letter or the id from
 * `useDrafts`. `saved` is undefined while loading and null when there is none; pass every change to
 * `save`, and pass `id` as `draftId` when sending.
 */
export function useDraft(id: string) {
  const scope = useApp((s) => s.scope);
  const [loaded, setLoaded] = useState<{ scope: AccountScope; id: string; draft: DraftContent | null }>();
  useEffect(() => {
    if (!scope) return;
    let current = true;
    scope.draft(id).then((draft) => current && setLoaded({ scope, id, draft }), ignoreClosed);
    return () => {
      current = false;
      scope.autosave.flush(id).catch(ignoreClosed);
    };
  }, [scope, id]);
  return useMemo(
    () => ({
      saved: loaded && loaded.scope === scope && loaded.id === id ? loaded.draft : undefined,
      save: (content: DraftContent) => scope?.autosave.put(id, content),
    }),
    [loaded, scope, id],
  );
}

// ---- This device ----

/** Of the mailbox on the home screen. Undefined while loading. */
export const useMailboxColor = (): MailboxColorId | undefined =>
  useLocal(['settings'], 'mailbox', async (scope) => {
    const color = await readSetting(scope.db, 'mailboxColor');
    return isMailboxColor(color) ? color : MAILBOX_COLOR_DEFAULT;
  });

export const useReminder = () => useLocal(['settings'], '', () => app().reminder());
