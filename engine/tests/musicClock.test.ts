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
});
