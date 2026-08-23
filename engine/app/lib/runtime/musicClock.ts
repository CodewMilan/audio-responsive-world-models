export type NowMs = () => number;

export type MediaClockSource = Pick<
  HTMLMediaElement,
  "currentTime" | "paused" | "play" | "pause"
>;

/**
 * Song-time clock. Prefer an attached audio element so prompts stay
 * locked to the playing track. Fall back to wall time when no media
 * is attached (tests, missing mp3).
 */
export class MusicClock {
  private playing = false;
  private offsetSec = 0;
  private startedAtMs = 0;
  private media: MediaClockSource | null = null;

  constructor(private readonly nowMs: NowMs = () => performance.now()) {}

  attachMedia(media: MediaClockSource | null): void {
    this.media = media;
  }

  get isPlaying(): boolean {
    if (this.media) return !this.media.paused;
    return this.playing;
  }

  now(): number {
    if (this.media) return Math.max(0, this.media.currentTime);
    if (!this.playing) return this.offsetSec;
    return this.offsetSec + (this.nowMs() - this.startedAtMs) / 1000;
  }

  play(): void {
    if (this.media) {
      void this.media.play();
      return;
    }
    if (this.playing) return;
    this.startedAtMs = this.nowMs();
    this.playing = true;
  }

  pause(): void {
    if (this.media) {
      this.media.pause();
      return;
    }
    if (!this.playing) return;
    this.offsetSec = this.now();
    this.playing = false;
  }

  seek(timeSec: number): void {
    const next = Math.max(0, timeSec);
    if (this.media) {
      this.media.currentTime = next;
      return;
    }
    this.offsetSec = next;
    if (this.playing) this.startedAtMs = this.nowMs();
  }

  reset(): void {
    if (this.media) {
      this.media.pause();
      this.media.currentTime = 0;
    }
    this.playing = false;
    this.offsetSec = 0;
    this.startedAtMs = 0;
  }
}
