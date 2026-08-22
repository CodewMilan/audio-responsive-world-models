import { readFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { SummaryError } from "../app/lib/music/types";
import { parseMusicalSummary } from "../app/lib/music/validateSummary";

const fixturePath = path.join(
  process.cwd(),
  "fixtures/summaries/daft_punk_instant_crush_ending_loop.json",
);

describe("parseMusicalSummary", () => {
  it("accepts the Instant Crush fixture from docs.md", async () => {
    const summary = parseMusicalSummary(
      JSON.parse(await readFile(fixturePath, "utf8")),
    );
    expect(summary.songId).toBe("daft_punk_instant_crush_ending_loop");
    expect(summary.bpm).toBe(111.11);
    expect(summary.sections).toHaveLength(4);
    expect(summary.sections[0]?.start).toBe(0);
    expect(summary.notableMoments.map((m) => m.time)).toEqual([1, 9.5, 41.92]);
  });

  it("allows a null bpm", () => {
    const summary = parseMusicalSummary({
      songId: "ambient",
      durationSec: 10,
      bpm: null,
      beatConfidence: 0.1,
      keyEstimate: "C major",
      keyMode: "major",
      harmonicCharacter: "none",
      brightnessLabel: "dark",
      harmonicPercussiveBalance: "balanced",
      spectralMotion: "static",
      spectralWidth: "narrow",
      sections: [
        {
          start: 0,
          end: 10,
          label: "A",
          energyMean: 0.2,
          energyPeak: 0.4,
          brightness: 0.1,
          onsetRate: 0.5,
          trend: "steady",
          dominance: "sparse",
        },
      ],
      notableMoments: [],
    });
    expect(summary.bpm).toBeNull();
  });

  it("sorts sections and moments", () => {
    const summary = parseMusicalSummary({
      songId: "shuffled",
      durationSec: 20,
      bpm: 90,
      beatConfidence: 0.8,
      keyEstimate: "A minor",
      keyMode: "minor",
      harmonicCharacter: "Am",
      brightnessLabel: "warm",
      harmonicPercussiveBalance: "harmonic-dominant",
      spectralMotion: "flowing",
      spectralWidth: "full",
      sections: [
        {
          start: 10,
          end: 20,
          label: "b",
          energyMean: 0.5,
          energyPeak: 0.6,
          brightness: 0.4,
          onsetRate: 1,
          trend: "steady",
          dominance: "balanced",
        },
        {
          start: 0,
          end: 10,
          label: "a",
          energyMean: 0.4,
          energyPeak: 0.5,
          brightness: 0.3,
          onsetRate: 1,
          trend: "building",
          dominance: "vocal-led",
        },
      ],
      notableMoments: [
        { time: 12, kind: "loudest", strength: 1 },
        { time: 2, kind: "energy-jump", strength: 0.4 },
      ],
    });
    expect(summary.sections.map((s) => s.label)).toEqual(["a", "b"]);
    expect(summary.notableMoments.map((m) => m.time)).toEqual([2, 12]);
  });

  it("rejects a moment outside the song", () => {
    expect(() =>
      parseMusicalSummary({
        songId: "bad",
        durationSec: 10,
        bpm: 100,
        beatConfidence: 0.9,
        keyEstimate: "C",
        keyMode: "unknown",
        harmonicCharacter: "x",
        brightnessLabel: "bright",
        harmonicPercussiveBalance: "balanced",
        spectralMotion: "restless",
        spectralWidth: "wide",
        sections: [
          {
            start: 0,
            end: 10,
            label: "a",
            energyMean: 0.5,
            energyPeak: 1,
            brightness: 0.5,
            onsetRate: 1,
            trend: "steady",
            dominance: "balanced",
          },
        ],
        notableMoments: [{ time: 99, kind: "loudest", strength: 1 }],
      }),
    ).toThrow(SummaryError);
  });

  it("rejects a missing songId", () => {
    expect(() => parseMusicalSummary({ durationSec: 10 })).toThrow(SummaryError);
  });
});
