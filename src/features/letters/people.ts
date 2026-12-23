import { useMemo } from 'react';

import { personName, useAccount } from '@/data';
import type { Connection } from '@/domain/types';

/** Someone whose letters are still here but who deleted their account. */
export const SOMEONE = 'Someone who left';

export const nameOf = (person: Connection | null | undefined) => (person ? personName(person) : SOMEONE);

export interface People {
  all: Connection[];
  byUser: ReadonlyMap<string, Connection>;
  name: (userId: string) => string;
}

/** Everyone the account is or was connected with, by user id. */
export function usePeople(): People {
  const connections = useAccount()?.connections;
  return useMemo(() => {
    const all = [...(connections ?? [])].sort(
      (a, b) => Number(b.favorite) - Number(a.favorite) || personName(a).localeCompare(personName(b)),
    );
    const byUser = new Map(all.map((c) => [c.user_id, c]));
    return { all, byUser, name: (userId) => nameOf(byUser.get(userId)) };
  }, [connections]);
}
