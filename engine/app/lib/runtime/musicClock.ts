export type NowMs = () => number;

/**
 * Song-time clock. Uses an injected now() so tests can drive it.
 * Playback is wall-clock based until Phase 5 audio files exist.
 */
export class MusicClock {
  private playing = false;
  private offsetSec = 0;
  private startedAtMs = 0;

  constructor(private readonly nowMs: NowMs = () => performance.now()) {}

  get isPlaying(): boolean {
    return this.playing;
  }

  now(): number {
    if (!this.playing) return this.offsetSec;
    return this.offsetSec + (this.nowMs() - this.startedAtMs) / 1000;
  }

  play(): void {
    if (this.playing) return;
    this.startedAtMs = this.nowMs();
    this.playing = true;
  }

  pause(): void {
    if (!this.playing) return;
    this.offsetSec = this.now();
    this.playing = false;
  }

  seek(timeSec: number): void {
    this.offsetSec = Math.max(0, timeSec);
    if (this.playing) this.startedAtMs = this.nowMs();
  }

  reset(): void {
    this.playing = false;
    this.offsetSec = 0;
    this.startedAtMs = 0;
  }
}
