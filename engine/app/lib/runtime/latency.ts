import { DEFAULT_LOOKAHEAD_MS } from "./visualState";

export const LOOKAHEAD_MIN_MS = 4500;
export const LOOKAHEAD_MAX_MS = 9000;
export const LOOKAHEAD_SAFETY_MS = 400;
export const LATENCY_WINDOW = 12;

export type LatencySnapshot = {
  ackMs: number | null;
  lastEffectiveMs: number | null;
  medianMs: number | null;
  p90Ms: number | null;
  lookaheadMs: number;
  sampleCount: number;
  pending: boolean;
};

export function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return DEFAULT_LOOKAHEAD_MS;
  if (sorted.length === 1) return sorted[0]!;
  const idx = Math.min(sorted.length - 1, Math.max(0, (sorted.length - 1) * p));
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  const t = idx - lo;
  return sorted[lo]! * (1 - t) + sorted[hi]! * t;
}

export function recommendLookaheadMs(samples: readonly number[]): number {
  if (samples.length === 0) return DEFAULT_LOOKAHEAD_MS;
  const sorted = [...samples].sort((a, b) => a - b);
  const p90 = percentile(sorted, 0.9);
  return Math.round(
    Math.min(LOOKAHEAD_MAX_MS, Math.max(LOOKAHEAD_MIN_MS, p90 + LOOKAHEAD_SAFETY_MS)),
  );
}

/**
 * Measures prompt → visible-change latency and turns p90 into lookahead.
 * `markDisplayed` is the true sample (first generation, or "Peak landed").
 */
export class LatencyTelemetry {
  private sentAt: number | null = null;
  private acceptedAt: number | null = null;
  private samples: number[] = [];
  ackMs: number | null = null;
  lastEffectiveMs: number | null = null;

  markPromptSent(now = Date.now()): void {
    this.sentAt = now;
    this.acceptedAt = null;
  }

  markPromptAccepted(now = Date.now()): void {
    this.acceptedAt = now;
    if (this.sentAt !== null) this.ackMs = Math.max(0, now - this.sentAt);
  }

  markDisplayed(now = Date.now()): boolean {
    if (this.sentAt === null) return false;
    const effective = Math.max(0, now - this.sentAt);
    this.lastEffectiveMs = effective;
    this.samples.push(effective);
    if (this.samples.length > LATENCY_WINDOW) this.samples.shift();
    this.sentAt = null;
    this.acceptedAt = null;
    return true;
  }

  /** First `generation_started` after a prompt is a display proxy. */
  markGenerationStarted(now = Date.now()): boolean {
    return this.markDisplayed(now);
  }

  snapshot(): LatencySnapshot {
    const sorted = [...this.samples].sort((a, b) => a - b);
    return {
      ackMs: this.ackMs,
      lastEffectiveMs: this.lastEffectiveMs,
      medianMs: sorted.length ? percentile(sorted, 0.5) : null,
      p90Ms: sorted.length ? percentile(sorted, 0.9) : null,
      lookaheadMs: recommendLookaheadMs(this.samples),
      sampleCount: this.samples.length,
      pending: this.sentAt !== null,
    };
  }
}
