import { personName } from '@/data';
import { LABELS } from '@/domain/catalog';
import type { Account, Connection } from '@/domain/types';

export function labelText(person: Pick<Connection, 'label' | 'label_custom'>): string | null {
  if (!person.label) return null;
  if (person.label === 'custom') return person.label_custom;
  return LABELS.find((l) => l.id === person.label)?.name ?? null;
}

const byName = (a: Connection, b: Connection) =>
  personName(a).localeCompare(personName(b), undefined, { sensitivity: 'base' });

/** Favorites first, then by name. Connections that have ended are listed apart. */
export function sortPeople(connections: readonly Connection[]) {
  const current = connections.filter((c) => c.active);
  return {
    current: current.sort((a, b) => Number(b.favorite) - Number(a.favorite) || byName(a, b)),
    past: connections.filter((c) => !c.active).sort(byName),
  };
}

export const isBlocked = (account: Account, userId: string) => account.blocked.some((b) => b.user_id === userId);
