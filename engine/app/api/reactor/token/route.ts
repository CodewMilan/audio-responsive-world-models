import { NextResponse } from "next/server";
import {
  ReactorTokenError,
  mintReactorToken,
} from "../../../lib/server/reactorToken";

/**
 * GET /api/reactor/token
 *
 * GET + Cache-Control: private so the browser HTTP cache serves repeat
 * getJwt hops without a network round trip. The handler still POSTs to
 * Reactor /tokens server-side. JWT is scoped to xmax/x2 only.
 */
export async function GET() {
  try {
    const { jwt, cacheMaxAge } = await mintReactorToken();
    return NextResponse.json(
      { jwt },
      { headers: { "Cache-Control": `private, max-age=${cacheMaxAge}` } },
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
