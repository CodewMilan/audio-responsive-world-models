import { parseFrame } from "./frameProtocol";
import type { CameraHandle } from "../reactor/camera";

export const DEFAULT_GLASSES_WS = () => {
  const proto = window.location.protocol === "https:" ? "wss" : "ws";
  const host = window.location.hostname;
  const port = 3001;
  return `${proto}://${host}:${port}/camera?role=viewer`;
};

export type GlassesHandle = CameraHandle & {
  source: "glasses";
};

/**
 * Receive NKC1 JPEG frames over WebSocket, paint them to a canvas,
 * and expose a MediaStreamTrack for X2 publishSource.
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
  const paint = (bitmap: ImageBitmap) => {
    if (!sized || canvas.width !== bitmap.width || canvas.height !== bitmap.height) {
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      sized = true;
    }
    ctx.drawImage(bitmap, 0, 0);
    bitmap.close();
  };

  ws.onmessage = (event) => {
    if (!(event.data instanceof ArrayBuffer)) return;
    let payload: Uint8Array;
    try {
      payload = parseFrame(event.data).payload;
    } catch {
      return;
    }
    const jpeg = new Uint8Array(payload);
    void createImageBitmap(new Blob([jpeg.buffer], { type: "image/jpeg" }))
      .then(paint)
      .catch(() => {
        // Bad JPEG — drop the frame.
      });
  };

  const stream = canvas.captureStream(24);
  const track = stream.getVideoTracks()[0];
  if (!track) throw new Error("canvas.captureStream produced no video track");
  track.contentHint = "detail";

  // Keep the capturer emitting even if a frame is late.
  const keepalive = window.setInterval(() => {
    if (!sized) return;
    ctx.drawImage(canvas, 0, 0);
  }, 1000 / 24);

  return {
    source: "glasses",
    track,
    stream,
    stop: () => {
      window.clearInterval(keepalive);
      ws.close();
      stream.getTracks().forEach((t) => t.stop());
    },
  };
}
