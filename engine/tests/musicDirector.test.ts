import { readFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  assertDirectorPromptSafe,
  buildDirectorSystemPrompt,
  buildDirectorUserMessage,
} from "../app/lib/director/directorPrompt";
import { directSong } from "../app/lib/director/musicDirector";
import { parseMusicalSummary } from "../app/lib/music/validateSummary";

const summary = parseMusicalSummary(
  JSON.parse(
    await readFile(
      path.join(
        process.cwd(),
        "fixtures/summaries/daft_punk_instant_crush_ending_loop.json",
      ),
      "utf8",
    ),
  ),
);

describe("director prompts", () => {
  it("never include camera frames or seed ids", () => {
    const system = buildDirectorSystemPrompt();
    const user = buildDirectorUserMessage(summary);
    expect(() => assertDirectorPromptSafe(system, user)).not.toThrow();
    expect(system.toLowerCase()).not.toMatch(/camera frame/);
    expect(system).toMatch(/Never add, invent, duplicate, or replace people/i);
    expect(system).toMatch(/Never change the room/i);
    expect(user).not.toMatch(/seedId/);
    expect(user).toContain(summary.songId);
  });
});

describe("directSong", () => {
  it("sanitizes a mocked LLM completion", async () => {
    const directed = await directSong(summary, {
      complete: async () =>
        `<think>ignore</think> {"visualIdentity":{"style":"neon rain","palette":"cyan","worldBehavior":"fluid"},"persistentRules":["preserve major subjects"],"events":[{"time":9.5,"type":"energy-jump","targetIntensity":0.42},{"time":41.92,"type":"peak","targetIntensity":1}]}`,
    });
    expect(directed.source).toBe("llm");
    expect(directed.score.visualIdentity.style).toBe("neon rain");
    expect(directed.score.events.map((e) => e.time)).toEqual([0, 9.5, 41.92]);
    expect(directed.score.events.some((e) => "seedId" in e)).toBe(false);
  });

  it("falls back to the authored fixture without an LLM", async () => {
    const previousAnthropic = process.env.ANTHROPIC_API_KEY;
    const previousGemini = process.env.GEMINI_API_KEY;
    delete process.env.ANTHROPIC_API_KEY;
    delete process.env.GEMINI_API_KEY;
    try {
      const directed = await directSong(summary);
      expect(directed.source).toBe("fixture");
      expect(directed.score.events.map((e) => e.time)).toEqual([
        0, 9.5, 18.96, 41.92,
      ]);
    } finally {
      if (previousAnthropic !== undefined) {
        process.env.ANTHROPIC_API_KEY = previousAnthropic;
      }
      if (previousGemini !== undefined) {
        process.env.GEMINI_API_KEY = previousGemini;
      }
    }
  });
});
