/**
 * Laptop webcam acquisition. Phase 6 adds Ray-Ban DAT → WebSocket as
 * a second source; both publish the same X2 `source` slot.
 *
 * contentHint = "detail" holds resolution steady and lets the browser
 * adapt framerate instead. A mid-session resolution change can crash X2.
 */

export type CameraHandle = {
  track: MediaStreamTrack;
  stream: MediaStream;
  stop: () => void;
};

export async function acquireLaptopCamera(): Promise<CameraHandle> {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: false,
    video: {
      width: { ideal: 1280 },
      height: { ideal: 720 },
      facingMode: "user",
    },
  });

  const track = stream.getVideoTracks()[0];
  if (!track) {
    stream.getTracks().forEach((t) => t.stop());
    throw new Error("No video track from getUserMedia");
  }
  track.contentHint = "detail";

  return {
    track,
    stream,
    stop: () => {
      stream.getTracks().forEach((t) => t.stop());
    },
  };
}
