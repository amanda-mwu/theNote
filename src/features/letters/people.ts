import { useMemo } from 'react';

import { hushedPeople, personName, useAccount } from '@/data';
import type { Connection } from '@/domain/types';

/** Someone whose letters are still here but who deleted their account. */
export const SOMEONE = 'Someone who left';

export const nameOf = (person: Connection | null | undefined) => (person ? personName(person) : SOMEONE);

export interface People {
  all: Connection[];
  /** User ids of those kept quiet. Sorted: it is part of a list's key. */
  quiet: string[];
  /** Quiet or blocked: what they sent is never pointed out. Sorted, too. */
  hushed: string[];
  byUser: ReadonlyMap<string, Connection>;
  name: (userId: string) => string;
}

/** Everyone the account is or was connected with, by user id. */
export function usePeople(): People {
  const account = useAccount();
  const connections = account?.connections;
  const blocked = account?.blocked;
  return useMemo(() => {
    const all = [...(connections ?? [])].sort(
      (a, b) => Number(b.favorite) - Number(a.favorite) || personName(a).localeCompare(personName(b)),
    );
    const byUser = new Map(all.map((c) => [c.user_id, c]));
    const quiet = all.filter((c) => c.muted).map((c) => c.user_id).sort();
    const hushed = hushedPeople({ connections: connections ?? [], blocked: blocked ?? [] });
    return { all, quiet, hushed, byUser, name: (userId) => nameOf(byUser.get(userId)) };
  }, [connections, blocked]);
}
