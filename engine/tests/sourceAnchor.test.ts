import { describe, expect, it } from "vitest";
import { sourceAnchorBlock } from "../app/lib/reactor/sourceAnchor";

describe("sourceAnchorBlock", () => {
  it("states the camera is the world reference and dedups extra rules", () => {
    const block = sourceAnchorBlock([
      "The source camera is the world reference.",
      "preserve major subjects",
    ]);
    expect(block).toMatch(/source camera is the world reference/i);
    expect(block).toMatch(/preserve the current camera/i);
    expect(block.match(/source camera is the world reference/gi)?.length).toBe(1);
    expect(block).toMatch(/preserve major subjects/i);
  });
});
