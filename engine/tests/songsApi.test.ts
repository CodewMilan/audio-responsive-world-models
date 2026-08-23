import { describe, expect, it } from "vitest";
import { GET as listSongs } from "../app/api/songs/route";
import { GET as getAudio } from "../app/api/songs/[id]/audio/route";
import { GET as getSummary } from "../app/api/songs/[id]/summary/route";

describe("GET /api/songs", () => {
  it("returns at least one valid song listing", async () => {
    const res = await listSongs();
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      songs: Array<{
        id: string;
        durationSec: number;
        sectionCount: number;
        momentCount: number;
      }>;
    };
    expect(body.songs.length).toBeGreaterThanOrEqual(1);
    const crush = body.songs.find(
      (s) => s.id === "daft_punk_instant_crush_ending_loop",
    );
    expect(crush).toMatchObject({
      durationSec: 90,
      sectionCount: 4,
      momentCount: 3,
    });
  });
});

describe("GET /api/songs/:id/summary", () => {
  it("returns the Instant Crush summary", async () => {
    const res = await getSummary(new Request("http://localhost/api/songs/x/summary"), {
      params: Promise.resolve({ id: "daft_punk_instant_crush_ending_loop" }),
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      summary: { songId: string; notableMoments: Array<{ time: number }> };
    };
    expect(body.summary.songId).toBe("daft_punk_instant_crush_ending_loop");
    expect(body.summary.notableMoments.map((m) => m.time)).toEqual([
      1, 9.5, 41.92,
    ]);
  });

  it("404s a missing song", async () => {
    const res = await getSummary(new Request("http://localhost/api/songs/x/summary"), {
      params: Promise.resolve({ id: "not_a_real_song" }),
    });
    expect(res.status).toBe(404);
    const body = (await res.json()) as { error: string };
    expect(body.error).toMatch(/not found/i);
  });
});

describe("GET /api/songs/:id/audio", () => {
  it("serves the Instant Crush mp3", async () => {
    const res = await getAudio(new Request("http://localhost/api/songs/x/audio"), {
      params: Promise.resolve({ id: "daft_punk_instant_crush_ending_loop" }),
    });
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toMatch(/audio\/mpeg/);
    const buf = Buffer.from(await res.arrayBuffer());
    expect(buf.byteLength).toBeGreaterThan(1000);
  });

  it("404s a missing mp3", async () => {
    const res = await getAudio(new Request("http://localhost/api/songs/x/audio"), {
      params: Promise.resolve({ id: "not_a_real_song" }),
    });
    expect(res.status).toBe(404);
  });
});
