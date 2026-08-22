/**
 * Laptop webcam acquisition for Phase 1.
 * Phase 6 replaces this with the Ray-Ban DAT → WebSocket track.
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
