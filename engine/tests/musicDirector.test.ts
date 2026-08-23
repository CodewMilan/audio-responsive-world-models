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

const SEEDS = [
  {
    id: "trippy-river-landscape-wavy-sky",
    filename: "trippy-river-landscape-wavy-sky.jpg",
    category: "surreal-landscape" as const,
    oneLiner: "A psychedelic river landscape.",
    markdown: "**One-liner:** A psychedelic river landscape.",
  },
  {
    id: "abstract-cosmic-nebula-explosion-art",
    filename: "abstract-cosmic-nebula-explosion-art.jpg",
    category: "party-psychedelic" as const,
    oneLiner: "An exploding cosmic nebula.",
    markdown: "**One-liner:** An exploding cosmic nebula.",
  },
];

describe("director prompts", () => {
  it("never include camera frames, and always carry the zero-humans rule", () => {
    const system = buildDirectorSystemPrompt();
    const user = buildDirectorUserMessage(summary);
    expect(() => assertDirectorPromptSafe(system, user)).not.toThrow();
    expect(system.toLowerCase()).not.toMatch(/camera frame/);
    expect(system).toMatch(/ZERO HUMANS/);
    expect(system).toMatch(/Never change the room/i);
    expect(user).toContain(summary.songId);
  });

  it("omits seed instructions when the catalog is empty", () => {
    const system = buildDirectorSystemPrompt([]);
    expect(system).not.toMatch(/SEED IMAGES ARE THE VISUAL BASIS/);
    expect(system).not.toMatch(/"seedId"/);
  });

  it("teaches the seed catalog when one is supplied", () => {
    const system = buildDirectorSystemPrompt(SEEDS);
    const user = buildDirectorUserMessage(summary, SEEDS);
    expect(system).toMatch(/SEED IMAGES ARE THE VISUAL BASIS/);
    expect(system).toMatch(/MINIMAL AND SUBTLE/);
    expect(system).toMatch(/"cut" \| "morph"/);
    expect(user).toMatch(/seed_catalog/);
    expect(user).toContain("trippy-river-landscape-wavy-sky");
  });

  it("shuffles the catalog deterministically per song", () => {
    const a = buildDirectorUserMessage(summary, SEEDS);
    const b = buildDirectorUserMessage(summary, SEEDS);
    expect(a).toBe(b);
  });

  it("rejects a prompt that lost the zero-humans rule", () => {
    expect(() => assertDirectorPromptSafe("be creative", "{}")).toThrow(
      /ZERO HUMANS/,
    );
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
    // No catalog supplied → no seed can be assigned.
    expect(directed.score.events.every((e) => e.seedId === undefined)).toBe(true);
  });

  it("assigns and repairs seed ids when a catalog is supplied", async () => {
    const directed = await directSong(summary, {
      seeds: SEEDS,
      complete: async () =>
        `{"visualIdentity":{"style":"neon rain","palette":"cyan","worldBehavior":"fluid"},"persistentRules":[],"events":[{"time":9.5,"type":"energy-jump","targetIntensity":0.42,"seedId":"trippy-river-landscape-wavy-sky","transition":"cut"},{"time":41.92,"type":"peak","targetIntensity":1,"seedId":"not-a-real-seed","transition":"cut"}]}`,
    });
    const events = directed.score.events;
    expect(events.every((e) => typeof e.seedId === "string")).toBe(true);
    // The unknown id falls back to the previous seed for continuity...
    expect(events.at(-1)!.seedId).toBe("trippy-river-landscape-wavy-sky");
    // ...which makes that "cut" a morph, since the seed did not change.
    expect(events.at(-1)!.transition).toBe("morph");
    expect(directed.score.seeds?.map((s) => s.id)).toEqual([
      "trippy-river-landscape-wavy-sky",
    ]);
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
