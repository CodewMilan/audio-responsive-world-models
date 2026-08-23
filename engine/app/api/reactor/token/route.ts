import { NextResponse } from "next/server";
import {
  ReactorTokenError,
  mintReactorToken,
} from "../../../lib/server/reactorToken";

export const dynamic = "force-dynamic";

/**
 * GET /api/reactor/token
 *
 * Always mint a fresh JWT. Browser HTTP caching of this route is
 * disabled — a rotated REACTOR_API_KEY would otherwise keep serving
 * a dead token and X2 would 401 on session create.
 */
export async function GET() {
  try {
    const { jwt } = await mintReactorToken();
    return NextResponse.json(
      { jwt },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (e) {
    if (e instanceof ReactorTokenError) {
      return NextResponse.json({ error: e.message }, { status: e.status });
    }
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Token mint failed" },
      { status: 500 },
    );
  }
}
