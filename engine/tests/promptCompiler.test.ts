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
    expect(prompt).toMatch(/live camera stream is the world reference/i);
    expect(prompt).toMatch(/geometry, layout, furniture, walls, and floor scale/i);
    expect(prompt).not.toMatch(/make it cyberpunk/i);
  });

  it("always carries the zero-humans rule, at every point in the score", () => {
    for (const t of [0, 9.5, 20, 35.42, 41.92, 45]) {
      const prompt = compilePrompt(visualStateAt(score, t, 6500));
      expect(prompt, `t=${t}`).toMatch(/ZERO HUMANS/);
      expect(prompt.length, `t=${t}`).toBeLessThanOrEqual(X2_PROMPT_MAX_CHARS);
    }
  });

  it("keeps the zero-humans rule even when the body would overflow", () => {
    const state = visualStateAt(score, 20, 6500);
    const bloated = {
      ...state,
      style: "x".repeat(900),
      palette: "y".repeat(900),
      worldBehavior: "z".repeat(900),
    };
    const prompt = compilePrompt(bloated);
    expect(prompt.length).toBeLessThanOrEqual(X2_PROMPT_MAX_CHARS);
    expect(prompt).toMatch(/ZERO HUMANS/);
    expect(prompt).toMatch(/Empty environment only\.$/);
  });

  it("describes the seed blend as decisive on a cut and subtle on a morph", () => {
    const base = visualStateAt(score, 20, 6500);
    const cut = compilePrompt({
      ...base,
      seedId: "trippy-river-landscape-wavy-sky",
      transition: "cut",
    });
    const morph = compilePrompt({
      ...base,
      seedId: "trippy-river-landscape-wavy-sky",
      transition: "morph",
    });
    expect(cut).toMatch(/decisively/i);
    expect(morph).toMatch(/subtly/i);
    for (const p of [cut, morph]) {
      expect(p).toMatch(/geometry/i);
    }
  });

  it("omits seed language when no seed is active", () => {
    const prompt = compilePrompt({
      ...visualStateAt(score, 20, 6500),
      seedId: null,
    });
    expect(prompt).not.toMatch(/adopt the reference image/i);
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
