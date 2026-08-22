import { describe, expect, it } from "vitest";
import { firstSendTimeForEvent, PromptScheduler } from "../app/lib/runtime/promptScheduler";
import { loadInstantCrush } from "./helpers/instantCrush";

const { score } = await loadInstantCrush();

describe("PromptScheduler", () => {
  it("starts the peak transition at 35.42s", () => {
    expect(firstSendTimeForEvent(41.92, 18.96, 6500)).toBeCloseTo(35.42, 5);
    const scheduler = new PromptScheduler(score, 6500);
    const before = scheduler.tick(35.4);
    const start = scheduler.tick(35.42);
    expect(start.state.approaching?.time).toBe(41.92);
    expect(start.time).toBeCloseTo(35.42, 5);
    expect(before.state.approaching?.time ?? before.state.lastEvent?.time).not.toBe(
      41.92,
    );
  });

  it("does not resend an unchanged compiled prompt", () => {
    const scheduler = new PromptScheduler(score, 6500);
    const first = scheduler.tick(20);
    const again = scheduler.tick(20.05);
    expect(first.shouldSend).toBe(true);
    expect(again.shouldSend).toBe(false);
    expect(again.prompt).toBe(first.prompt);
  });

  it("sends again after a meaningful intensity change", () => {
    const scheduler = new PromptScheduler(score, 6500);
    const start = scheduler.tick(35.42);
    const later = scheduler.tick(40);
    expect(start.shouldSend).toBe(true);
    expect(later.shouldSend).toBe(true);
    expect(later.state.intensity).toBeGreaterThan(start.state.intensity);
  });

  it("clears dedup on seek so playback can resync", () => {
    const scheduler = new PromptScheduler(score, 6500);
    scheduler.tick(20);
    const seeked = scheduler.seek(20);
    expect(seeked.shouldSend).toBe(true);
  });

  it("does not call X2 for a beat pulse", () => {
    const scheduler = new PromptScheduler(score, 6500);
    scheduler.tick(20);
    const pulse = scheduler.pulse(20);
    expect(pulse.shouldSend).toBe(false);
    expect(pulse.state.motionEnergy).toBeGreaterThan(0);
  });

  it("marks the peak-prep checkpoint as a send reason", () => {
    const scheduler = new PromptScheduler(score, 6500);
    scheduler.tick(35.42, 35_420);
    const prep = scheduler.tick(41, 41_000);
    expect(prep.state.phase).toBe("peak-prep");
    expect(prep.shouldSend).toBe(true);
    expect(prep.reason).toBe("peak-checkpoint");
  });

  it("accepts a live lookahead update", () => {
    const scheduler = new PromptScheduler(score, 6500);
    scheduler.setLookaheadMs(5000);
    expect(scheduler.lookaheadMillis).toBe(5000);
    const start = scheduler.tick(36.92);
    expect(start.state.approaching?.time).toBe(41.92);
  });
});
