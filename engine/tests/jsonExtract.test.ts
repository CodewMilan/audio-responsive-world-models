import { describe, expect, it } from "vitest";
import { extractJsonObject, stripReasoning } from "../app/lib/director/jsonExtract";

describe("jsonExtract", () => {
  it("strips think blocks and finds the JSON object", () => {
    const raw = `<think>planning</think> Here you go:\n{"ok":true,"n":1}`;
    expect(extractJsonObject(stripReasoning(raw))).toEqual({ ok: true, n: 1 });
  });

  it("handles an unterminated think prefix", () => {
    const raw = `<think>still going\n{"ok":true}`;
    expect(extractJsonObject(stripReasoning(raw))).toEqual({ ok: true });
  });
});
