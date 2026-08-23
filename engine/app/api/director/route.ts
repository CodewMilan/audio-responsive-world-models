import { NextResponse } from "next/server";
import { directSong } from "../../lib/director/musicDirector";
import { DirectorError, type DirectedScore } from "../../lib/director/types";
import { getSummary } from "../../lib/music/summaryStore";
import { SummaryError } from "../../lib/music/types";
import { loadSeedCatalog } from "../../lib/seeds/seedCatalog";

/**
 * POST /api/director  { songId }
 *
 * Offline Music Director. Never in the video loop.
 * Poll the same URL: 202 pending, then 200 DirectedScore.
 */

type Job =
  | { status: "pending"; startedAt: number }
  | { status: "done"; result: DirectedScore; completedAt: number }
  | { status: "error"; error: string; failStatus: number; failedAt: number };

const jobs = new Map<string, Job>();
const CACHE_TTL_MS = 30 * 60 * 1000;
const ERROR_TTL_MS = 60_000;

export async function POST(request: Request) {
  let songId: string;
  try {
    const body = (await request.json()) as { songId?: string };
    if (typeof body.songId !== "string" || !body.songId.trim()) {
      return NextResponse.json({ error: "Missing songId" }, { status: 400 });
    }
    songId = body.songId.trim();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const now = Date.now();
  const existing = jobs.get(songId);
  if (existing?.status === "done" && now - existing.completedAt < CACHE_TTL_MS) {
    return NextResponse.json(existing.result);
  }
  if (existing?.status === "error" && now - existing.failedAt < ERROR_TTL_MS) {
    return NextResponse.json({ error: existing.error }, { status: existing.failStatus });
  }
  if (existing?.status === "pending") {
    return NextResponse.json(
      { status: "pending", startedAt: existing.startedAt },
      { status: 202 },
    );
  }

  jobs.set(songId, { status: "pending", startedAt: now });
  void runDirector(songId).then(
    (result) => {
      jobs.set(songId, { status: "done", result, completedAt: Date.now() });
    },
    (err: unknown) => {
      const failStatus =
        err instanceof DirectorError || err instanceof SummaryError
          ? err.status
          : 500;
      jobs.set(songId, {
        status: "error",
        error: err instanceof Error ? err.message : "Director failed",
        failStatus,
        failedAt: Date.now(),
      });
    },
  );

  return NextResponse.json({ status: "pending", startedAt: now }, { status: 202 });
}

async function runDirector(songId: string): Promise<DirectedScore> {
  const [summary, seeds] = await Promise.all([
    getSummary(songId),
    loadSeedCatalog(),
  ]);
  return directSong(summary, { seeds });
}

/** Test helper — clears the in-memory job cache. */
export function _resetDirectorJobsForTests(): void {
  jobs.clear();
}
