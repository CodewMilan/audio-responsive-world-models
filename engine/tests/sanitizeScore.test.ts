import { readFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { sanitizeScore } from "../app/lib/director/sanitizeScore";
import { REQUIRED_PERSISTENT_RULES } from "../app/lib/director/types";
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

describe("sanitizeScore", () => {
  it("keeps Instant Crush events at 9.5 / 18.96 / 41.92 and opens at t=0", async () => {
    const score = sanitizeScore(
      JSON.parse(
        await readFile(
          path.join(
            process.cwd(),
            "fixtures/scores/daft_punk_instant_crush_ending_loop.json",
          ),
          "utf8",
        ),
      ),
      summary,
    );
    expect(score.events.map((e) => e.time)).toEqual([0, 9.5, 18.96, 41.92]);
    expect(score.events[3]).toMatchObject({ type: "peak", targetIntensity: 1 });
    for (const rule of REQUIRED_PERSISTENT_RULES) {
      expect(score.persistentRules).toContain(rule);
    }
  });

  it("snaps near-anchor times and drops inventions", () => {
    const score = sanitizeScore(
      {
        visualIdentity: {},
        events: [
          { time: 9.4, type: "energy-jump", targetIntensity: 0.4 },
          { time: 33, type: "peak", targetIntensity: 1 },
          { time: 41.8, type: "peak", targetIntensity: 2 },
        ],
      },
      summary,
    );
    expect(score.events.map((e) => e.time)).toEqual([0, 9.5, 41.92]);
    expect(score.events.find((e) => e.time === 41.92)?.targetIntensity).toBe(1);
  });

  it("enforces the min gap by keeping the earlier event", () => {
    const score = sanitizeScore(
      {
        events: [
          { time: 18.96, type: "section-transition", targetIntensity: 0.5 },
          { time: 19.5, type: "energy-jump", targetIntensity: 0.9 },
        ],
      },
      summary,
    );
    expect(score.events.filter((e) => e.time >= 18)).toEqual([
      {
        time: 18.96,
        type: "section-transition",
        targetIntensity: 0.5,
        seedId: undefined,
        transition: "morph",
        atmosphere: undefined,
        environment: undefined,
        lighting: undefined,
        materialTransformation: undefined,
        motionEnergy: undefined,
      },
    ]);
  });

  it("defaults impacts to a cut and everything else to a morph", () => {
    const score = sanitizeScore(
      {
        events: [
          { time: 9.5, type: "energy-jump", targetIntensity: 0.6 },
          { time: 18.96, type: "section-transition", targetIntensity: 0.5 },
          { time: 41.92, type: "peak", targetIntensity: 1 },
        ],
      },
      summary,
    );
    const byTime = new Map(score.events.map((e) => [e.time, e.transition]));
    expect(byTime.get(9.5)).toBe("cut");
    expect(byTime.get(18.96)).toBe("morph");
    expect(byTime.get(41.92)).toBe("cut");
  });
});
