/**
 * Newest-wins frame gate.
 *
 * Decoding a JPEG is async and its duration varies with image content, so
 * firing an independent decode per arriving frame lets them complete out of
 * order — frame N+1 paints, then frame N lands on top of it and the canvas
 * jumps backwards in time. While the camera is still, consecutive frames are
 * near-identical and this is invisible; while the camera pans, every
 * inversion is a visible snap backwards, which a video-to-video model then
 * smears into trails.
 *
 * The gate enforces two rules:
 *   1. Exactly one decode is in flight at a time.
 *   2. Only the newest queued frame is kept; anything superseded while a
 *      decode was running is dropped rather than shown late.
 *
 * Dropping is correct here: the renderer is configured newest-frame
 * (keep_backlog=false), so a late frame has no value.
 */

export type FrameGateStats = {
  /** Frames actually painted. */
  presented: number;
  /** Arrived already older than what is on screen. */
  droppedStale: number;
  /** Replaced by a newer frame before their decode could start. */
  droppedSuperseded: number;
  /** Decode threw (corrupt JPEG). */
  droppedUndecodable: number;
};

export interface FrameGate {
  /** Offer a frame. Returns false if it was rejected as stale. */
  submit(frameId: number, jpeg: Uint8Array): boolean;
  stop(): void;
  /** Frame id most recently painted, or -1 before the first paint. */
  readonly presentedFrameId: number;
  readonly stats: Readonly<FrameGateStats>;
}

export function createFrameGate<T>(options: {
  decode: (jpeg: Uint8Array) => Promise<T>;
  present: (frame: T, frameId: number) => void;
  /** Release a decoded frame that will not be presented (e.g. ImageBitmap). */
  dispose?: (frame: T) => void;
}): FrameGate {
  const { decode, present, dispose } = options;

  let pending: { frameId: number; jpeg: Uint8Array } | null = null;
  let decoding = false;
  let presentedFrameId = -1;
  let stopped = false;

  const stats: FrameGateStats = {
    presented: 0,
    droppedStale: 0,
    droppedSuperseded: 0,
    droppedUndecodable: 0,
  };

  const release = (frame: T) => {
    try {
      dispose?.(frame);
    } catch {
      // Disposal is best-effort.
    }
  };

  async function drain(): Promise<void> {
    if (decoding) return;
    decoding = true;
    try {
      while (pending && !stopped) {
        const next = pending;
        pending = null;

        if (next.frameId <= presentedFrameId) {
          stats.droppedStale += 1;
          continue;
        }

        let decoded: T;
        try {
          decoded = await decode(next.jpeg);
        } catch {
          stats.droppedUndecodable += 1;
          continue;
        }

        if (stopped) {
          release(decoded);
          return;
        }
        // A newer frame may have been presented while this one decoded.
        if (next.frameId <= presentedFrameId) {
          release(decoded);
          stats.droppedStale += 1;
          continue;
        }

        presentedFrameId = next.frameId;
        stats.presented += 1;
        present(decoded, next.frameId);
      }
    } finally {
      decoding = false;
    }
  }

  return {
    submit(frameId: number, jpeg: Uint8Array): boolean {
      if (stopped) return false;
      if (frameId <= presentedFrameId) {
        stats.droppedStale += 1;
        return false;
      }
      if (pending) {
        // Newest wins — the queued frame is already obsolete.
        if (frameId <= pending.frameId) {
          stats.droppedStale += 1;
          return false;
        }
        stats.droppedSuperseded += 1;
      }
      pending = { frameId, jpeg };
      void drain();
      return true;
    },
    stop(): void {
      stopped = true;
      pending = null;
    },
    get presentedFrameId(): number {
      return presentedFrameId;
    },
    get stats(): Readonly<FrameGateStats> {
      return stats;
    },
  };
}
