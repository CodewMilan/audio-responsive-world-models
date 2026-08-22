import { describe, expect, it } from "vitest";
import {
  ENC_JPEG,
  HEADER_SIZE,
  encodeFrame,
  parseFrame,
} from "../app/lib/camera/frameProtocol";

function sample(overrides: Partial<Parameters<typeof encodeFrame>[0]> = {}) {
  const payload = new Uint8Array([0xff, 0xd8, 0x00, 0x01, 0xff, 0xd9]);
  return encodeFrame({
    frameId: 18273,
    timestampUs: 1_700_000_123_456,
    width: 1280,
    height: 720,
    encoding: ENC_JPEG,
    encodeLatencyMs: 12,
    payload,
    ...overrides,
  });
}

describe("frameProtocol", () => {
  it("round-trips a JPEG frame header", () => {
    const parsed = parseFrame(sample());
    expect(parsed.frameId).toBe(18273);
    expect(parsed.width).toBe(1280);
    expect(parsed.height).toBe(720);
    expect(parsed.encoding).toBe(ENC_JPEG);
    expect(parsed.encodeLatencyMs).toBe(12);
    expect(parsed.timestampUs).toBe(1_700_000_123_456);
    expect([...parsed.payload]).toEqual([0xff, 0xd8, 0x00, 0x01, 0xff, 0xd9]);
  });

  it("rejects a truncated header", () => {
    expect(() => parseFrame(sample().subarray(0, 10))).toThrow(/Truncated header/);
  });

  it("rejects a truncated payload", () => {
    const full = sample();
    expect(() => parseFrame(full.subarray(0, HEADER_SIZE + 2))).toThrow(
      /Truncated payload/,
    );
  });

  it("rejects bad magic", () => {
    const buf = sample();
    buf[0] = 0x00;
    expect(() => parseFrame(buf)).toThrow(/Bad magic/);
  });

  it("parses a Kotlin ByteBuffer layout (putLong timestamp, reserved zeros)", () => {
    const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
    const out = new Uint8Array(HEADER_SIZE + jpeg.byteLength);
    const view = new DataView(out.buffer);
    out.set([0x4e, 0x4b, 0x43, 0x31], 0);
    view.setUint32(4, 99, true);
    view.setBigUint64(8, 9_001_002_003n, true);
    view.setUint16(16, 1920, true);
    view.setUint16(18, 1080, true);
    view.setUint8(20, ENC_JPEG);
    view.setUint8(21, 0);
    view.setUint16(22, 0, true);
    view.setUint32(24, jpeg.byteLength, true);
    view.setUint32(28, 7, true);
    out.set(jpeg, HEADER_SIZE);

    const parsed = parseFrame(out);
    expect(parsed.frameId).toBe(99);
    expect(parsed.timestampUs).toBe(9_001_002_003);
    expect(parsed.width).toBe(1920);
    expect(parsed.height).toBe(1080);
    expect(parsed.encodeLatencyMs).toBe(7);
    expect([...parsed.payload]).toEqual([0xff, 0xd8, 0xff, 0xd9]);
  });
});
