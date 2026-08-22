/** Unit-interval easing used by visual-state interpolation. */

export function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

/** Slow start, accelerate into the hit. `t²(2 − t)` matches the docs §10 samples. */
export function peakEase(t: number): number {
  const x = clamp01(t);
  return x * x * (2 - x);
}

export function easeOutPeak(t: number): number {
  return 1 - peakEase(1 - clamp01(t));
}

export function smoothstep(t: number): number {
  const x = clamp01(t);
  return x * x * (3 - 2 * x);
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * clamp01(t);
}
