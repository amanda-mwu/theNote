import type { KeyValue } from './secureStore';

/** Age information of the App Store or Google Play. Implemented in `platform/ageRange`. */
export interface AgeSignalPort {
  /** Whether this person's region has such rules; null when the system does not say. */
  applies(): Promise<boolean | null>;
  /** May show a system question. Null upper bound: unknown, declined, unsupported or an adult. */
  read(): Promise<{ shared: boolean; maxAge: number | null }>;
}

/** The youngest teen and the youngest adult. */
export const AGE_GATES = { threshold1: 13, threshold2: 18 } as const;

/**
 * The highest age the person can have, or null when the store names no upper bound.
 *
 * Google documents both bounds as inclusive: under 13 is 0 to 12.
 * Apple's sandbox table ("Testing age assurance in sandbox") is inclusive too: under 13 is null to 12,
 * then 13 to 15 and 16 to 17. Its page for `upperBound` says instead that the value equals an age gate,
 * which would make under 13 arrive as 13. We ask Apple for the gates 13 and 18, so on iOS a bound equal to
 * one of them is read as "below that gate". Ranges between gates span at least two years, so a shorter
 * one (12 to 13) can only be inclusive.
 */
export function maxAgeOf(os: string, lower: number | null | undefined, upper: number | null | undefined): number | null {
  if (upper == null) return null;
  const isGate = os === 'ios' && (upper === AGE_GATES.threshold1 || upper === AGE_GATES.threshold2);
  return isGate && (lower == null || upper - lower >= 2) ? upper - 1 : upper;
}

const KEY = 'thenote.agesignal';
const ASK_AGAIN_MS = 30 * 24 * 3_600_000;

/**
 * The upper age bound to report, or null for "do nothing". After someone declined, the system
 * question is not repeated at every launch.
 */
export async function readAgeSignal(port: AgeSignalPort, store: KeyValue, now: number): Promise<number | null> {
  try {
    const declinedAt = Number((await store.get(KEY)) ?? 0);
    if (declinedAt && now - declinedAt < ASK_AGAIN_MS) return null;
    if ((await port.applies()) === false) return null;
    const { shared, maxAge } = await port.read();
    if (!shared) await store.set(KEY, String(now));
    return typeof maxAge === 'number' && Number.isInteger(maxAge) && maxAge >= 0 ? maxAge : null;
  } catch {
    return null;
  }
}
