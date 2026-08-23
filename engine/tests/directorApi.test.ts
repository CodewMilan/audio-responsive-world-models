import { afterEach, describe, expect, it } from "vitest";
import { POST, _resetDirectorJobsForTests } from "../app/api/director/route";

afterEach(() => {
  _resetDirectorJobsForTests();
});

async function pollDirector(songId: string) {
  const request = () =>
    POST(
      new Request("http://localhost/api/director", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ songId }),
      }),
    );

  let res = await request();
  for (let i = 0; i < 40 && res.status === 202; i++) {
    await new Promise((r) => setTimeout(r, 25));
    res = await request();
  }
  return res;
}

describe("POST /api/director", () => {
  it("rejects a missing songId", async () => {
    const res = await POST(
      new Request("http://localhost/api/director", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({}),
      }),
    );
    expect(res.status).toBe(400);
  });

  it("returns a sanitized Instant Crush score", async () => {
    const previous = process.env.ANTHROPIC_API_KEY;
    const previousGemini = process.env.GEMINI_API_KEY;
    delete process.env.ANTHROPIC_API_KEY;
    delete process.env.GEMINI_API_KEY;
    try {
      const res = await pollDirector("daft_punk_instant_crush_ending_loop");
      expect(res.status).toBe(200);
      const body = (await res.json()) as {
        songId: string;
        source: string;
        score: { events: Array<{ time: number; type: string; seedId?: string }> };
      };
      expect(body.songId).toBe("daft_punk_instant_crush_ending_loop");
      expect(body.source).toBe("fixture");
      expect(body.score.events.map((e) => e.time)).toEqual([0, 9.5, 18.96, 41.92]);
      // The real seed catalog is loaded, so every event carries a seed.
      expect(body.score.events.every((e) => typeof e.seedId === "string")).toBe(
        true,
      );
    } finally {
      if (previous !== undefined) process.env.ANTHROPIC_API_KEY = previous;
      if (previousGemini !== undefined) process.env.GEMINI_API_KEY = previousGemini;
    }
  });
});
