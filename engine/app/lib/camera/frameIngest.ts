import { FrameProtocolError, parseFrame, type CameraFrame } from "./frameProtocol";

export type CameraStats = {
  phoneConnected: boolean;
  viewerCount: number;
  framesReceived: number;
  framesDropped: number;
  framesSkipped: number;
  lastFrameId: number | null;
  width: number | null;
  height: number | null;
  fps: number;
  bytesPerSec: number;
  lastEncodeLatencyMs: number | null;
  lastInterFrameMs: number | null;
  lastError: string | null;
};

export function emptyStats(): CameraStats {
  return {
    phoneConnected: false,
    viewerCount: 0,
    framesReceived: 0,
    framesDropped: 0,
    framesSkipped: 0,
    lastFrameId: null,
    width: null,
    height: null,
    fps: 0,
    bytesPerSec: 0,
    lastEncodeLatencyMs: null,
    lastInterFrameMs: null,
    lastError: null,
  };
}

export type IngestResult =
  | { ok: true; frame: CameraFrame; skipped: number }
  | { ok: false; reason: "stale" | "protocol"; error?: string };

export class FrameIngest {
  lastFrameId: number | null = null;
  lastAcceptMs: number | null = null;
  framesReceived = 0;
  framesDropped = 0;
  framesSkipped = 0;
  lastEncodeLatencyMs: number | null = null;
  lastInterFrameMs: number | null = null;
  lastError: string | null = null;
  width: number | null = null;
  height: number | null = null;
  private windowBytes = 0;
  private windowFrames = 0;
  private windowStartMs = 0;
  fps = 0;
  bytesPerSec = 0;

  accept(input: ArrayBuffer | Uint8Array, nowMs = Date.now()): IngestResult {
    let frame: CameraFrame;
    try {
      frame = parseFrame(input);
    } catch (e) {
      this.framesDropped += 1;
      this.lastError = e instanceof Error ? e.message : "parse failed";
      return { ok: false, reason: "protocol", error: this.lastError };
    }

    if (this.lastFrameId !== null && frame.frameId <= this.lastFrameId) {
      this.framesDropped += 1;
      this.lastError = `Stale frame ${frame.frameId} (last ${this.lastFrameId})`;
      return { ok: false, reason: "stale" };
    }

    let skipped = 0;
    if (this.lastFrameId !== null && frame.frameId > this.lastFrameId + 1) {
      skipped = frame.frameId - this.lastFrameId - 1;
      this.framesSkipped += skipped;
    }

    if (this.lastAcceptMs !== null) {
      this.lastInterFrameMs = nowMs - this.lastAcceptMs;
    }
    this.lastAcceptMs = nowMs;
    this.lastFrameId = frame.frameId;
    this.lastEncodeLatencyMs = frame.encodeLatencyMs;
    this.width = frame.width;
    this.height = frame.height;
    this.framesReceived += 1;
    this.lastError = null;
    this.noteBandwidth(frame.payload.byteLength + 32, nowMs);
    return { ok: true, frame, skipped };
  }

  snapshot(extra: Pick<CameraStats, "phoneConnected" | "viewerCount">): CameraStats {
    return {
      ...extra,
      framesReceived: this.framesReceived,
      framesDropped: this.framesDropped,
      framesSkipped: this.framesSkipped,
      lastFrameId: this.lastFrameId,
      width: this.width,
      height: this.height,
      fps: this.fps,
      bytesPerSec: this.bytesPerSec,
      lastEncodeLatencyMs: this.lastEncodeLatencyMs,
      lastInterFrameMs: this.lastInterFrameMs,
      lastError: this.lastError,
    };
  }

  private noteBandwidth(bytes: number, nowMs: number): void {
    if (this.windowStartMs === 0) this.windowStartMs = nowMs;
    this.windowBytes += bytes;
    this.windowFrames += 1;
    const elapsed = nowMs - this.windowStartMs;
    if (elapsed >= 1000) {
      this.fps = (this.windowFrames * 1000) / elapsed;
      this.bytesPerSec = (this.windowBytes * 1000) / elapsed;
      this.windowBytes = 0;
      this.windowFrames = 0;
      this.windowStartMs = nowMs;
    }
  }
}

export function isProtocolError(e: unknown): e is FrameProtocolError {
  return e instanceof FrameProtocolError;
}
