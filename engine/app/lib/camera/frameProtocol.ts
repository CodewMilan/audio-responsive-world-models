/** Binary camera frame: 32-byte little-endian header + JPEG payload. */

export const MAGIC = new Uint8Array([0x4e, 0x4b, 0x43, 0x31]); // NKC1
export const HEADER_SIZE = 32;
export const ENC_JPEG = 1;
export const MAX_PAYLOAD_BYTES = 4 * 1024 * 1024;

export class FrameProtocolError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "FrameProtocolError";
  }
}

export type CameraFrame = {
  frameId: number;
  timestampUs: number;
  width: number;
  height: number;
  encoding: number;
  encodeLatencyMs: number;
  payload: Uint8Array;
};

function requireMagic(bytes: Uint8Array): void {
  if (
    bytes[0] !== MAGIC[0] ||
    bytes[1] !== MAGIC[1] ||
    bytes[2] !== MAGIC[2] ||
    bytes[3] !== MAGIC[3]
  ) {
    throw new FrameProtocolError("Bad magic — expected NKC1");
  }
}

export function encodeFrame(frame: CameraFrame): Uint8Array {
  if (frame.payload.byteLength > MAX_PAYLOAD_BYTES) {
    throw new FrameProtocolError("Payload too large");
  }
  const out = new Uint8Array(HEADER_SIZE + frame.payload.byteLength);
  const view = new DataView(out.buffer, out.byteOffset, out.byteLength);
  out.set(MAGIC, 0);
  view.setUint32(4, frame.frameId >>> 0, true);
  view.setUint32(8, frame.timestampUs >>> 0, true);
  view.setUint32(12, Math.floor(frame.timestampUs / 0x1_0000_0000), true);
  view.setUint16(16, frame.width, true);
  view.setUint16(18, frame.height, true);
  view.setUint8(20, frame.encoding);
  view.setUint32(24, frame.payload.byteLength, true);
  view.setUint32(28, frame.encodeLatencyMs >>> 0, true);
  out.set(frame.payload, HEADER_SIZE);
  return out;
}

export function parseFrame(input: ArrayBuffer | Uint8Array): CameraFrame {
  const bytes =
    input instanceof Uint8Array ? input : new Uint8Array(input);
  if (bytes.byteLength < HEADER_SIZE) {
    throw new FrameProtocolError(
      `Truncated header (${bytes.byteLength} < ${HEADER_SIZE})`,
    );
  }
  requireMagic(bytes);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const payloadLen = view.getUint32(24, true);
  if (payloadLen <= 0 || payloadLen > MAX_PAYLOAD_BYTES) {
    throw new FrameProtocolError(`Invalid payload length: ${payloadLen}`);
  }
  if (bytes.byteLength < HEADER_SIZE + payloadLen) {
    throw new FrameProtocolError(
      `Truncated payload (${bytes.byteLength} < ${HEADER_SIZE + payloadLen})`,
    );
  }
  const timestampLo = view.getUint32(8, true);
  const timestampHi = view.getUint32(12, true);
  return {
    frameId: view.getUint32(4, true),
    timestampUs: timestampLo + timestampHi * 0x1_0000_0000,
    width: view.getUint16(16, true),
    height: view.getUint16(18, true),
    encoding: view.getUint8(20),
    encodeLatencyMs: view.getUint32(28, true),
    payload: bytes.subarray(HEADER_SIZE, HEADER_SIZE + payloadLen),
  };
}
