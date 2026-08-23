import { describe, expect, it } from "vitest";
import { MusicClock } from "../app/lib/runtime/musicClock";

describe("MusicClock", () => {
  it("plays, pauses, seeks, and resumes without jumping", () => {
    let now = 10_000;
    const clock = new MusicClock(() => now);

    expect(clock.now()).toBe(0);
    clock.play();
    now += 2500;
    expect(clock.now()).toBeCloseTo(2.5, 5);

    clock.pause();
    now += 4000;
    expect(clock.now()).toBeCloseTo(2.5, 5);

    clock.seek(12);
    expect(clock.now()).toBe(12);
    clock.play();
    now += 1000;
    expect(clock.now()).toBeCloseTo(13, 5);
  });

  it("follows an attached audio element's currentTime", () => {
    const media = {
      currentTime: 4.2,
      paused: false,
      play: async () => {
        media.paused = false;
      },
      pause: () => {
        media.paused = true;
      },
    };
    const clock = new MusicClock(() => 0);
    clock.attachMedia(media);
    expect(clock.now()).toBeCloseTo(4.2, 5);
    expect(clock.isPlaying).toBe(true);
    clock.pause();
    expect(media.paused).toBe(true);
    media.currentTime = 11;
    expect(clock.now()).toBe(11);
    clock.seek(0);
    expect(media.currentTime).toBe(0);
  });
});
