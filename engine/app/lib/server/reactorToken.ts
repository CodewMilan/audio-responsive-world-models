import "server-only";
import {
  CACHE_SKEW_SECONDS,
  reactorTokenRequestBody,
} from "./tokenContract";

export { TOKEN_LIFETIME_SECONDS, reactorTokenRequestBody } from "./tokenContract";

export interface ReactorTokenResult {
  jwt: string;
  expiresAt: number;
  cacheMaxAge: number;
}

export class ReactorTokenError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

export async function mintReactorToken(): Promise<ReactorTokenResult> {
  const apiKey = process.env.REACTOR_API_KEY?.trim();
  if (!apiKey) {
    throw new ReactorTokenError(
      "REACTOR_API_KEY is not set on the server",
      500,
    );
  }

  const res = await fetch("https://api.reactor.inc/tokens", {
    method: "POST",
    headers: {
      "Reactor-API-Key": apiKey,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(reactorTokenRequestBody()),
  });

  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new ReactorTokenError(
      `Reactor /tokens returned ${res.status}${detail ? `: ${detail.slice(0, 180)}` : ""}`,
      res.status === 401 || res.status === 403 ? res.status : 502,
    );
  }

  const { jwt, expires_at } = (await res.json()) as {
    jwt: string;
    expires_at: number;
  };

  const nowSeconds = Math.floor(Date.now() / 1000);
  const cacheMaxAge = Math.max(0, expires_at - nowSeconds - CACHE_SKEW_SECONDS);
  return { jwt, expiresAt: expires_at, cacheMaxAge };
}
