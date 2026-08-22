import { describe, expect, it } from "vitest";
import { getSummary, listSongs } from "../app/lib/music/summaryStore";
import { SummaryError } from "../app/lib/music/types";

describe("summaryStore", () => {
  it("lists at least the Instant Crush fixture", async () => {
    const songs = await listSongs();
    expect(songs.length).toBeGreaterThanOrEqual(1);
    expect(songs.map((s) => s.id)).toContain(
      "daft_punk_instant_crush_ending_loop",
    );
  });

  it("loads a summary by songId", async () => {
    const summary = await getSummary("daft_punk_instant_crush_ending_loop");
    expect(summary.durationSec).toBe(90);
    expect(summary.sections).toHaveLength(4);
    expect(summary.notableMoments).toHaveLength(3);
  });

  it("returns 404 for a missing id", async () => {
    await expect(getSummary("does_not_exist")).rejects.toMatchObject({
      status: 404,
    } satisfies Partial<SummaryError>);
  });

  it("returns 400 for an empty id", async () => {
    await expect(getSummary("   ")).rejects.toMatchObject({ status: 400 });
  });
});
