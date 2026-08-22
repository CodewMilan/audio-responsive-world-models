import { describe, expect, it } from "vitest";
import { applyBeatPulse, visualStateAt } from "../app/lib/runtime/visualState";
import { loadInstantCrush } from "./helpers/instantCrush";

const { score } = await loadInstantCrush();

describe("visualStateAt", () => {
  it("starts the peak ramp at 35.42s for a 6.5s lookahead", () => {
    const before = visualStateAt(score, 35.41, 6500);
    const start = visualStateAt(score, 35.42, 6500);
    expect(before.approaching?.time ?? before.lastEvent?.time).not.toBe(41.92);
    expect(start.approaching?.time).toBe(41.92);
    expect(start.intensity).toBeCloseTo(0.55, 2);
  });

  it("lands at intensity 1.00 on the musical peak", () => {
    const peak = visualStateAt(score, 41.92, 6500);
    expect(peak.intensity).toBeCloseTo(1, 5);
    expect(peak.approaching).toBeNull();
    expect(peak.lastEvent?.type).toBe("peak");
  });

  it("eases into the peak (slower start, lands at 1.00)", () => {
    const samples = [35.42, 37, 38.5, 40, 41, 41.92].map((t) =>
      visualStateAt(score, t, 6500).intensity,
    );
    for (let i = 1; i < samples.length; i++) {
      expect(samples[i]!).toBeGreaterThan(samples[i - 1]!);
    }
    expect(samples[0]).toBeCloseTo(0.55, 2);
    expect(samples[3]).toBeCloseTo(0.84, 1);
    expect(samples[5]).toBeCloseTo(1, 5);
    expect(visualStateAt(score, 41, 6500).phase).toBe("peak-prep");
  });

  it("holds the peak look after the hit", () => {
    const atPeak = visualStateAt(score, 41.92, 6500);
    const held = visualStateAt(score, 43.5, 6500);
    expect(atPeak.phase).toBe("peak");
    expect(held.intensity).toBeCloseTo(1, 5);
    expect(held.lastEvent?.type).toBe("peak");
  });

  it("holds the last event after the song peak", () => {
    const after = visualStateAt(score, 80, 6500);
    expect(after.intensity).toBeCloseTo(1, 5);
    expect(after.lastEvent?.time).toBe(41.92);
  });
});

describe("applyBeatPulse", () => {
  it("only raises local motion energy", () => {
    const base = visualStateAt(score, 10, 6500);
    const pulsed = applyBeatPulse(base, 0.2);
    expect(pulsed.motionEnergy).toBeGreaterThan(base.motionEnergy);
    expect(pulsed.intensity).toBe(base.intensity);
    expect(pulsed.style).toBe(base.style);
  });
});
