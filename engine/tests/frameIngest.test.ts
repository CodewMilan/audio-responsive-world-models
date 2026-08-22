import { describe, expect, it } from "vitest";
import { FrameIngest } from "../app/lib/camera/frameIngest";
import { ENC_JPEG, encodeFrame } from "../app/lib/camera/frameProtocol";

function jpeg(id: number) {
  return encodeFrame({
    frameId: id,
    timestampUs: 1_000_000 + id,
    width: 640,
    height: 360,
    encoding: ENC_JPEG,
    encodeLatencyMs: 8,
    payload: new Uint8Array([0xff, 0xd8, id & 0xff, 0xff, 0xd9]),
  });
}

describe("FrameIngest", () => {
  it("accepts in-order frames and records size", () => {
    const ingest = new FrameIngest();
    const first = ingest.accept(jpeg(1), 1000);
    const second = ingest.accept(jpeg(2), 1040);
    expect(first.ok).toBe(true);
    expect(second.ok).toBe(true);
    expect(ingest.framesReceived).toBe(2);
    expect(ingest.width).toBe(640);
    expect(ingest.lastInterFrameMs).toBe(40);
  });

  it("drops stale / out-of-order frames", () => {
    const ingest = new FrameIngest();
    ingest.accept(jpeg(5));
    const stale = ingest.accept(jpeg(4));
    expect(stale.ok).toBe(false);
    if (!stale.ok) expect(stale.reason).toBe("stale");
    expect(ingest.framesDropped).toBe(1);
    expect(ingest.framesReceived).toBe(1);
  });

  it("counts skipped ids when a gap arrives", () => {
    const ingest = new FrameIngest();
    ingest.accept(jpeg(1));
    const gap = ingest.accept(jpeg(5));
    expect(gap.ok).toBe(true);
    if (gap.ok) expect(gap.skipped).toBe(3);
    expect(ingest.framesSkipped).toBe(3);
    expect(ingest.framesReceived).toBe(2);
  });

  it("drops a truncated packet as a protocol error", () => {
    const ingest = new FrameIngest();
    const bad = ingest.accept(jpeg(1).subarray(0, 8));
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.reason).toBe("protocol");
    expect(ingest.framesDropped).toBe(1);
  });
});
