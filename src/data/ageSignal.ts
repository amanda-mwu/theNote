import type { KeyValue } from './secureStore';

/** Age information of the App Store or Google Play. Implemented in `platform/ageRange`. */
export interface AgeSignalPort {
  /** Whether this person's region has such rules; null when the system does not say. */
  applies(): Promise<boolean | null>;
  /** May show a system question. Null upper bound: unknown, declined, unsupported or an adult. */
  read(): Promise<{ shared: boolean; maxAge: number | null }>;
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
