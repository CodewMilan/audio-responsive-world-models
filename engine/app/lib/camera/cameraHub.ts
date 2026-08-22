import { FrameIngest, emptyStats, type CameraStats } from "./frameIngest";

export const CAMERA_WS_PORT = Number(process.env.CAMERA_WS_PORT ?? 3001);
export const CAMERA_WS_PATH = "/camera";

type FrameListener = (bytes: Uint8Array) => void;

class CameraHub {
  readonly ingest = new FrameIngest();
  phoneConnected = false;
  viewerCount = 0;
  private listeners = new Set<FrameListener>();

  stats(): CameraStats {
    return this.ingest.snapshot({
      phoneConnected: this.phoneConnected,
      viewerCount: this.viewerCount,
    });
  }

  onFrame(listener: FrameListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  push(bytes: Uint8Array): boolean {
    const result = this.ingest.accept(bytes);
    if (!result.ok) return false;
    for (const listener of this.listeners) listener(bytes);
    return true;
  }
}

const globalForHub = globalThis as { __cameraHub?: CameraHub };

export function getCameraHub(): CameraHub {
  if (!globalForHub.__cameraHub) {
    globalForHub.__cameraHub = new CameraHub();
  }
  return globalForHub.__cameraHub;
}

export { emptyStats };
