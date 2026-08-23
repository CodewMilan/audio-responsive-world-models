import { describe, expect, it } from "vitest";
import { X2_PROMPT_MAX_CHARS } from "../app/lib/reactor/x2Policy";
import { compilePrompt } from "../app/lib/runtime/promptCompiler";
import { visualStateAt } from "../app/lib/runtime/visualState";
import { loadInstantCrush } from "./helpers/instantCrush";

const { score } = await loadInstantCrush();

describe("compilePrompt", () => {
  it("is deterministic and stays under the X2 cap", () => {
    const state = visualStateAt(score, 20, 6500);
    const a = compilePrompt(state);
    const b = compilePrompt(state);
    expect(a).toBe(b);
    expect(a.length).toBeLessThanOrEqual(X2_PROMPT_MAX_CHARS);
  });

  it("always includes continuity invariants", () => {
    const prompt = compilePrompt(visualStateAt(score, 20, 6500));
    expect(prompt).toMatch(/continuous live video/i);
    expect(prompt).toMatch(/do not change the room/i);
    expect(prompt).toMatch(/do not add, invent/i);
    expect(prompt).toMatch(/source camera is the world reference/i);
    expect(prompt).not.toMatch(/make it cyberpunk/i);
  });

  it("uses stronger intensity language as the peak approaches", () => {
    const low = compilePrompt(visualStateAt(score, 35.42, 6500));
    const high = compilePrompt(visualStateAt(score, 41.5, 6500));
    const lowI = Number(low.match(/Intensity (\d+\.\d+)/)?.[1]);
    const highI = Number(high.match(/Intensity (\d+\.\d+)/)?.[1]);
    expect(highI).toBeGreaterThan(lowI);
    expect(high).toMatch(/peak/i);
    expect(high).toMatch(/final peak preparation|maximum luminous/i);
  });
});
