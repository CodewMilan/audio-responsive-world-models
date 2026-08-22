import { describe, expect, it } from "vitest";
import { GET } from "../app/api/camera/stats/route";
import { getCameraHub } from "../app/lib/camera/cameraHub";
import { ENC_JPEG, encodeFrame } from "../app/lib/camera/frameProtocol";

describe("GET /api/camera/stats", () => {
  it("reports ingest counters after a frame is pushed", async () => {
    const hub = getCameraHub();
    hub.push(
      encodeFrame({
        frameId: 7,
        timestampUs: 1_000,
        width: 640,
        height: 360,
        encoding: ENC_JPEG,
        encodeLatencyMs: 5,
        payload: new Uint8Array([0xff, 0xd8, 0xff, 0xd9]),
      }),
    );
    const res = await GET();
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      framesReceived: number;
      width: number;
      wsPort: number;
      wsPath: string;
    };
    expect(body.framesReceived).toBeGreaterThanOrEqual(1);
    expect(body.width).toBe(640);
    expect(body.wsPort).toBe(3001);
    expect(body.wsPath).toBe("/camera");
  });
});
