import { describe, expect, it } from "vitest";
import { sourceAnchorBlock } from "../app/lib/reactor/sourceAnchor";

describe("sourceAnchorBlock", () => {
  it("states the camera is the world reference and dedups extra rules", () => {
    const block = sourceAnchorBlock([
      "Live camera stream is the world reference.",
      "preserve major subjects",
    ]);
    expect(block).toMatch(/live camera stream is the world reference/i);
    expect(block).toMatch(/geometry, layout, furniture, walls, and floor scale/i);
    expect(block).toMatch(/preserve major subjects/i);
    // The duplicate invariant must appear exactly once.
    expect(block.match(/world reference/gi)).toHaveLength(1);
  });

  it("scopes a reference image to palette and light only", () => {
    const block = sourceAnchorBlock();
    expect(block).toMatch(/reference image supplies palette, light, and material/i);
    expect(block).toMatch(/never a new location or new objects/i);
  });
});
