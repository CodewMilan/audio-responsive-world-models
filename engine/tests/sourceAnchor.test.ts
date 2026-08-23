import { describe, expect, it } from "vitest";
import { sourceAnchorBlock } from "../app/lib/reactor/sourceAnchor";

describe("sourceAnchorBlock", () => {
  it("states the camera is the world reference and dedups extra rules", () => {
    const block = sourceAnchorBlock([
      "The source camera is the world reference.",
      "preserve major subjects",
    ]);
    expect(block).toMatch(/source camera is the world reference/i);
    expect(block).toMatch(/do not change the room/i);
    expect(block).toMatch(/do not add, invent/i);
    expect(block).toMatch(/preserve major subjects/i);
  });
});
