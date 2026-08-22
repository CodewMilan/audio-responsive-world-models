import { X2_MODEL_ID } from "../reactor/x2Policy";

export const TOKEN_LIFETIME_SECONDS = 6 * 60 * 60;
export const CACHE_SKEW_SECONDS = 60;

/** Body posted to https://api.reactor.inc/tokens — scoped to X2 only. */
export function reactorTokenRequestBody() {
  return {
    expires_after: TOKEN_LIFETIME_SECONDS,
    authorization_details: [
      {
        type: "session",
        resources: { models: { match: [X2_MODEL_ID] } },
        constraints: { max_sessions: 5 },
      },
    ],
  };
}
