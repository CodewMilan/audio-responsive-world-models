import { describe, expect, it } from "vitest";
import {
  TOKEN_LIFETIME_SECONDS,
  reactorTokenRequestBody,
} from "../app/lib/server/tokenContract";

describe("reactor token contract", () => {
  it("scopes the JWT to X2 only and asks for a 6h lifetime", () => {
    expect(reactorTokenRequestBody()).toEqual({
      expires_after: TOKEN_LIFETIME_SECONDS,
      authorization_details: [
        {
          type: "session",
          resources: { models: { match: ["xmax/x2"] } },
          constraints: { max_sessions: 5 },
        },
      ],
    });
    expect(TOKEN_LIFETIME_SECONDS).toBe(6 * 60 * 60);
  });
});
