import { describe, expect, it } from "vitest";
import { buildPhase1ContinuityPrompt } from "../app/lib/reactor/continuityPrompt";
import { X2_PROMPT_MAX_CHARS } from "../app/lib/reactor/x2Policy";

describe("buildPhase1ContinuityPrompt", () => {
  it("stays under the X2 character cap", () => {
    const prompt = buildPhase1ContinuityPrompt();
    expect(prompt.length).toBeGreaterThan(80);
    expect(prompt.length).toBeLessThanOrEqual(X2_PROMPT_MAX_CHARS);
  });

  it("includes all four conceptual layers", () => {
    const prompt = buildPhase1ContinuityPrompt(0.35);
    expect(prompt).toMatch(/live camera stream is the world reference/i);
    expect(prompt).toMatch(/geometry, layout, furniture, walls, and floor scale/i);
    expect(prompt).toMatch(/intensity is 0\.35/);
    expect(prompt).toMatch(/same empty reality, transformed look only/i);
  });

  it("always carries the zero-humans rule", () => {
    const prompt = buildPhase1ContinuityPrompt(0.35);
    expect(prompt).toMatch(/ZERO HUMANS/);
    expect(prompt).toMatch(/erase them/i);
  });

  it("clamps intensity to 0..1", () => {
    expect(buildPhase1ContinuityPrompt(-1)).toMatch(/intensity is 0\.00/);
    expect(buildPhase1ContinuityPrompt(4)).toMatch(/intensity is 1\.00/);
  });

  it("is deterministic for the same intensity", () => {
    expect(buildPhase1ContinuityPrompt(0.72)).toBe(
      buildPhase1ContinuityPrompt(0.72),
    );
  });
});
