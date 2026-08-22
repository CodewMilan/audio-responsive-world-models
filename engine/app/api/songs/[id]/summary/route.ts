import { NextResponse } from "next/server";
import { getSummary } from "../../../../lib/music/summaryStore";
import { SummaryError } from "../../../../lib/music/types";

/** GET /api/songs/:id/summary */
export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  try {
    return NextResponse.json({ summary: await getSummary(id) });
  } catch (e) {
    if (e instanceof SummaryError) {
      return NextResponse.json({ error: e.message }, { status: e.status });
    }
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Summary failed" },
      { status: 500 },
    );
  }
}
