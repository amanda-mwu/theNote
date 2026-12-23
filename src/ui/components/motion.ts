/** Cues a screen may turn into haptics. Components never call the haptics module themselves. */
export type HapticCue = 'tap' | 'soft' | 'seal' | 'success';
export type OnHaptic = ((cue: HapticCue) => void) | undefined;

/** Part `from`..`to` of a 0 to 1 timeline, eased in and out. */
export function phase(p: number, from: number, to: number): number {
  'worklet';
  const x = Math.min(1, Math.max(0, (p - from) / (to - from)));
  return x < 0.5 ? 2 * x * x : 1 - (-2 * x + 2) ** 2 / 2;
}

/** Same, landing softly with a tiny overshoot. */
export function land(p: number, from: number, to: number): number {
  'worklet';
  const x = Math.min(1, Math.max(0, (p - from) / (to - from))) - 1;
  return 1 + 2.4 * x * x * x + 1.4 * x * x;
}

export function mix(a: number, b: number, k: number): number {
  'worklet';
  return a + (b - a) * k;
}
