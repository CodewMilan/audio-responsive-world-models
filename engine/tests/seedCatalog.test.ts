import { describe, expect, it } from "vitest";
import { loadSeedCatalog } from "../app/lib/seeds/seedCatalog";
import {
  HUMAN_BEARING_SEED_IDS,
  depictsHuman,
  resolveSeedId,
  shuffleForSong,
  type SeedEntry,
} from "../app/lib/seeds/types";

const catalog = await loadSeedCatalog();

function seed(id: string): SeedEntry {
  return {
    id,
    filename: `${id}.png`,
    category: "surreal-landscape",
    oneLiner: "",
    markdown: "",
  };
}

describe("seed catalog", () => {
  it("loads seeds from disk", () => {
    expect(catalog.length).toBeGreaterThan(0);
  });

  it("excludes every human-bearing seed", () => {
    for (const id of HUMAN_BEARING_SEED_IDS) {
      expect(catalog.some((s) => s.id === id), id).toBe(false);
    }
  });

  it("keeps landscape seeds whose text merely collides with human words", () => {
    // "crowded sunflowers", "celestial body", "silhouetted trees".
    for (const id of [
      "surreal-sunflower-field-planets-landscape",
      "open-door-sunset-night-landscape",
      "trippy-river-landscape-wavy-sky",
    ]) {
      expect(catalog.some((s) => s.id === id), id).toBe(true);
    }
  });

  it("flags a newly added seed that depicts a person", () => {
    expect(
      depictsHuman("some-new-seed", "**Subject:** A woman walking a neon street."),
    ).toBe(true);
    expect(
      depictsHuman("some-new-seed", "**Subject:** A crowded field of sunflowers."),
    ).toBe(false);
  });
});

describe("resolveSeedId", () => {
  const cat = [seed("trippy-river-landscape-wavy-sky"), seed("stained-glass")];

  it("passes an exact id through", () => {
    expect(resolveSeedId("stained-glass", cat, null)).toBe("stained-glass");
  });

  it("snaps a case/separator slip", () => {
    expect(resolveSeedId("Stained_Glass", cat, null)).toBe("stained-glass");
  });

  it("snaps a unique truncation", () => {
    expect(resolveSeedId("trippy-river", cat, null)).toBe(
      "trippy-river-landscape-wavy-sky",
    );
  });

  it("falls back to the previous seed for continuity", () => {
    expect(resolveSeedId("nonsense-xyz", cat, "stained-glass")).toBe(
      "stained-glass",
    );
  });

  it("returns null with no catalog", () => {
    expect(resolveSeedId("anything", [], null)).toBeNull();
  });
});

describe("shuffleForSong", () => {
  it("is deterministic per song and varies across songs", () => {
    const ids = (s: SeedEntry[]) => s.map((x) => x.id).join(",");
    expect(ids(shuffleForSong(catalog, "song-a"))).toBe(
      ids(shuffleForSong(catalog, "song-a")),
    );
    expect(ids(shuffleForSong(catalog, "song-a"))).not.toBe(
      ids(shuffleForSong(catalog, "song-b")),
    );
  });

  it("preserves every entry", () => {
    expect(shuffleForSong(catalog, "song-a")).toHaveLength(catalog.length);
  });
});
