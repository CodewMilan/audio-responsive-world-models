import { describe, expect, it, vi } from "vitest";
import {
  LIVE_KEEP_BACKLOG,
  X2_MODEL_ID,
  X2_PROMPT_MAX_CHARS,
  clampPrompt,
  createPromptSender,
  sessionDefaults,
  shouldSendPrompt,
} from "../app/lib/reactor/x2Policy";

describe("sessionDefaults", () => {
  it("uses X2, newest-frame, and the 1000-char prompt cap", () => {
    expect(sessionDefaults()).toEqual({
      modelId: "xmax/x2",
      keepBacklog: false,
      promptMaxChars: 1000,
    });
    expect(X2_MODEL_ID).toBe("xmax/x2");
    expect(LIVE_KEEP_BACKLOG).toBe(false);
    expect(X2_PROMPT_MAX_CHARS).toBe(1000);
  });
});

describe("clampPrompt", () => {
  it("trims whitespace", () => {
    expect(clampPrompt("  neon rain  ")).toBe("neon rain");
  });

  it("passes through prompts at the limit", () => {
    const exact = "x".repeat(X2_PROMPT_MAX_CHARS);
    expect(clampPrompt(exact)).toBe(exact);
  });

  it("truncates prompts over 1000 characters", () => {
    const over = "a".repeat(X2_PROMPT_MAX_CHARS + 40);
    const clamped = clampPrompt(over);
    expect(clamped.length).toBeLessThanOrEqual(X2_PROMPT_MAX_CHARS);
    expect(clamped.startsWith("aaa")).toBe(true);
  });
});

describe("shouldSendPrompt", () => {
  it("refuses an empty prompt", () => {
    expect(shouldSendPrompt(null, "   ")).toBe(false);
  });

  it("sends the first non-empty prompt", () => {
    expect(shouldSendPrompt(null, "transform the live scene")).toBe(true);
  });

  it("skips an identical prompt", () => {
    expect(
      shouldSendPrompt("transform the live scene", "transform the live scene"),
    ).toBe(false);
  });

  it("treats a clamped-equal overflow as a duplicate", () => {
    const base = "z".repeat(X2_PROMPT_MAX_CHARS);
    expect(shouldSendPrompt(base, base + "EXTRA")).toBe(false);
  });
});

describe("createPromptSender", () => {
  it("sends once, then dedups, then sends on change", async () => {
    const send = vi.fn(async () => {});
    const apply = createPromptSender(send);

    const first = await apply("  intensity 0.40  ");
    expect(first).toEqual({ sent: true, prompt: "intensity 0.40" });

    const dup = await apply("intensity 0.40");
    expect(dup.sent).toBe(false);
    expect(send).toHaveBeenCalledTimes(1);

    const next = await apply("intensity 0.72");
    expect(next.sent).toBe(true);
    expect(send).toHaveBeenCalledTimes(2);
    expect(send).toHaveBeenLastCalledWith("intensity 0.72");
  });

  it("does not call transport for empty input", async () => {
    const send = vi.fn(async () => {});
    const apply = createPromptSender(send);
    const result = await apply("   ");
    expect(result.sent).toBe(false);
    expect(send).not.toHaveBeenCalled();
  });
});
