import { ageBand, type AgeResult } from '@/domain/age';
import { LIMITS } from '@/domain/limits';

import type { KeyValue } from './secureStore';

const KEY = 'thenote.age';

interface Locked { band: 'too_young' | 'child'; until: string }

/** First day of the month in which the answer stops being true. */
function validUntil(birthMonth: string, band: 'too_young' | 'child'): string {
  const [year, month] = birthMonth.split('-').map(Number) as [number, number];
  const age = band === 'too_young' ? LIMITS.minimumAge : LIMITS.minimumAge + 1;
  return new Date(Date.UTC(year + age, month, 1)).toISOString();
}

/**
 * The age question asked before anything else. An answer under 13 stays on this device, also after
 * signing out, so going back and picking another year does not help. It ends by itself on the
 * birthday it was made for. Older answers are not stored.
 */
export class AgeGate {
  constructor(
    private readonly store: KeyValue,
    private readonly now: () => number,
  ) {}

  async locked(): Promise<Locked['band'] | null> {
    const raw = await this.store.get(KEY);
    if (!raw) return null;
    try {
      const { band, until } = JSON.parse(raw) as Locked;
      if ((band === 'too_young' || band === 'child') && Date.parse(until) > this.now()) return band;
    } catch {
      // Unreadable: ask again.
    }
    await this.store.remove(KEY);
    return null;
  }

  /** The band that counts, which is the first answer given here. Null for an impossible month. */
  async answer(birthMonth: string): Promise<AgeResult | null> {
    const band = ageBand(birthMonth, new Date(this.now()));
    if (band === null) return null;
    const locked = await this.locked();
    if (locked) return locked;
    if (band === 'too_young' || band === 'child') {
      await this.store.set(KEY, JSON.stringify({ band, until: validUntil(birthMonth, band) } satisfies Locked));
    }
    return band;
  }
}
