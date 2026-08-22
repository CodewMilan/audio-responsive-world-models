import { describe, expect, it } from "vitest";
import { peakEase, smoothstep } from "../app/lib/runtime/easing";

describe("peakEase", () => {
  it("starts slower than linear and finishes at 1", () => {
    expect(peakEase(0)).toBe(0);
    expect(peakEase(1)).toBe(1);
    expect(peakEase(0.5)).toBeLessThan(0.5);
    expect(peakEase(0.85)).toBeGreaterThan(0.7);
  });
});

describe("smoothstep", () => {
  it("is an S-curve through 0.5", () => {
    expect(smoothstep(0.5)).toBeCloseTo(0.5, 5);
    expect(smoothstep(0.25)).toBeLessThan(0.25);
    expect(smoothstep(0.75)).toBeGreaterThan(0.75);
  });
});
