import { createFrameGate } from "./frameGate";
import { parseFrame } from "./frameProtocol";
import type { CameraHandle } from "../reactor/camera";

export const DEFAULT_GLASSES_WS = () => {
  const proto = window.location.protocol === "https:" ? "wss" : "ws";
  const host = window.location.hostname;
  const port = 3001;
  return `${proto}://${host}:${port}/camera?role=viewer`;
};

/** Capture rate handed to captureStream; the browser samples at this rate. */
export const GLASSES_CAPTURE_FPS = 24;

/** If no frame arrives for this long, nudge the capturer so the track
 *  does not go idle mid-session. */
const STALL_NUDGE_MS = 500;

export type GlassesHandle = CameraHandle & {
  source: "glasses";
};

/**
 * Receive NKC1 JPEG frames over WebSocket, paint them to a canvas,
 * and expose a MediaStreamTrack for X2 publishSource.
 *
 * Frames go through a newest-wins gate so decodes cannot complete out of
 * order — see `frameGate.ts`. Out-of-order paints made the source stream
 * jump backwards during head motion, which the renderer smeared.
 */
export function acquireGlassesCamera(
  canvas: HTMLCanvasElement,
  url = DEFAULT_GLASSES_WS(),
): GlassesHandle {
  const ws = new WebSocket(url);
  ws.binaryType = "arraybuffer";

  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("2d canvas unavailable");

  let sized = false;
  let lastPaintMs = 0;

  const gate = createFrameGate<ImageBitmap>({
    // `submit` hands over a fresh slice, so the backing buffer is owned
    // outright and can go to Blob without another copy.
    decode: (jpeg) =>
      createImageBitmap(
        new Blob([jpeg.buffer as ArrayBuffer], { type: "image/jpeg" }),
      ),
    present: (bitmap) => {
      if (
        !sized ||
        canvas.width !== bitmap.width ||
        canvas.height !== bitmap.height
      ) {
        canvas.width = bitmap.width;
        canvas.height = bitmap.height;
        sized = true;
      }
      ctx.drawImage(bitmap, 0, 0);
      bitmap.close();
      lastPaintMs = performance.now();
    },
    dispose: (bitmap) => bitmap.close(),
  });

  ws.onmessage = (event) => {
    if (!(event.data instanceof ArrayBuffer)) return;
    try {
      const frame = parseFrame(event.data);
      gate.submit(frame.frameId, frame.payload.slice());
    } catch {
      // Malformed frame — drop it.
    }
  };

  const stream = canvas.captureStream(GLASSES_CAPTURE_FPS);
  const track = stream.getVideoTracks()[0];
  if (!track) throw new Error("canvas.captureStream produced no video track");
  track.contentHint = "detail";

  // captureStream(fps) samples on its own, so the canvas does not need to be
  // dirtied every tick. Only nudge it when the phone has actually stalled;
  // the old 24 Hz self-blit cost a full-canvas readback per frame.
  const watchdog = window.setInterval(() => {
    if (!sized) return;
    if (performance.now() - lastPaintMs < STALL_NUDGE_MS) return;
    ctx.drawImage(canvas, 0, 0);
  }, STALL_NUDGE_MS);

  return {
    source: "glasses",
    track,
    stream,
    stop: () => {
      window.clearInterval(watchdog);
      gate.stop();
      ws.close();
      stream.getTracks().forEach((t) => t.stop());
    },
  };
}
