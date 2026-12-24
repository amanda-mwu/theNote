import type { StampId, StationeryId } from './catalog';

/** The stamps whose colors and pictures go with each paper. */
export const PAPER_STAMPS: Record<StationeryId, readonly StampId[]> = {
  meadow: ['sprout', 'strawberry', 'wildflower', 'firefly'],
  sunset: ['heart', 'planet', 'crane', 'golden'],
  midnight: ['moon', 'crescent', 'firefly', 'planet'],
  sunday: ['teacup', 'cat', 'sprout', 'heart'],
  garden: ['strawberry', 'wildflower', 'teacup', 'golden'],
  cloud: ['crane', 'cat', 'moon', 'crescent'],
};

/** Spreads ids that differ in one character over the whole range (FNV-1a with a final mix). */
function scatter(text: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193);
  hash = Math.imul(hash ^ (hash >>> 15), 0x2c1b3c6d);
  return (hash ^ (hash >>> 13)) >>> 0;
}

/**
 * The stamp of a letter that is being written: always the same for one draft on one paper. Nobody picks it. The letter
 * that is sent takes it along and keeps it for good.
 */
export function stampFor(draftId: string, stationery: StationeryId): StampId {
  const fitting = PAPER_STAMPS[stationery];
  return fitting[scatter(draftId) % fitting.length]!;
}
