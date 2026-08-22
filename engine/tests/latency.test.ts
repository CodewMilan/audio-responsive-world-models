import { describe, expect, it } from "vitest";
import {
  LatencyTelemetry,
  LOOKAHEAD_MAX_MS,
  LOOKAHEAD_MIN_MS,
  percentile,
  recommendLookaheadMs,
} from "../app/lib/runtime/latency";
import { DEFAULT_LOOKAHEAD_MS } from "../app/lib/runtime/visualState";

describe("recommendLookaheadMs", () => {
  it("defaults to 6500 with no samples", () => {
    expect(recommendLookaheadMs([])).toBe(DEFAULT_LOOKAHEAD_MS);
  });

  it("uses p90 plus safety and clamps", () => {
    const next = recommendLookaheadMs([6100, 6200, 6800, 7200]);
    expect(next).toBeGreaterThanOrEqual(LOOKAHEAD_MIN_MS);
    expect(next).toBeLessThanOrEqual(LOOKAHEAD_MAX_MS);
    expect(next).toBeGreaterThanOrEqual(6800);
  });
});

describe("percentile", () => {
  it("returns the only sample", () => {
    expect(percentile([6100], 0.9)).toBe(6100);
  });
});

describe("LatencyTelemetry", () => {
  it("records ack and effective display latency", () => {
    const tel = new LatencyTelemetry();
    tel.markPromptSent(1000);
    tel.markPromptAccepted(1080);
    expect(tel.ackMs).toBe(80);
    expect(tel.markDisplayed(7500)).toBe(true);
    const snap = tel.snapshot();
    expect(snap.lastEffectiveMs).toBe(6500);
    expect(snap.sampleCount).toBe(1);
    expect(snap.lookaheadMs).toBeGreaterThanOrEqual(LOOKAHEAD_MIN_MS);
    expect(snap.pending).toBe(false);
  });

  it("ignores display marks with no pending prompt", () => {
    const tel = new LatencyTelemetry();
    expect(tel.markDisplayed(5000)).toBe(false);
    expect(tel.snapshot().sampleCount).toBe(0);
  });
});
