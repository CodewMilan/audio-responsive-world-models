import { NextResponse } from "next/server";
import { listSongs } from "../../lib/music/summaryStore";

/** GET /api/songs — list precomputed MusicalSummary fixtures. */
export async function GET() {
  try {
    return NextResponse.json({ songs: await listSongs() });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Failed to list songs" },
      { status: 500 },
    );
  }
}
