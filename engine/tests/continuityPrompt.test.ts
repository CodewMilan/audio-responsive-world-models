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
    expect(prompt).toMatch(/continuous live video/i);
    expect(prompt).toMatch(/preserve/i);
    expect(prompt).toMatch(/source camera is the world reference/i);
    expect(prompt).toMatch(/intensity is 0\.35/);
    expect(prompt).toMatch(/same reality, transformed look only/i);
    expect(prompt).toMatch(/do not add, invent, or replace people/i);
    expect(prompt).toMatch(/do not change the room/i);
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
