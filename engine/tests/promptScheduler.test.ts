import { describe, expect, it } from "vitest";
import {
  firstSendTimeForEvent,
  PromptScheduler,
} from "../app/lib/runtime/promptScheduler";
import { loadInstantCrush } from "./helpers/instantCrush";

const { score } = await loadInstantCrush();

describe("PromptScheduler (event-only)", () => {
  it("first tick emits an opening prompt", () => {
    const scheduler = new PromptScheduler(score, 6500);
    const first = scheduler.tick(0);
    expect(first.shouldSend).toBe(true);
    expect(first.reason).toBe("opening");
    expect(first.event).toBeNull();
  });

  it("does not send again between event boundaries", () => {
    // Event 1 (t=9.5) sends at t=3.0 with 6.5s lookahead. Between opening
    // and t=3, X2 must be left alone.
    const scheduler = new PromptScheduler(score, 6500);
    scheduler.tick(0);
    const idle = scheduler.tick(1);
    expect(idle.shouldSend).toBe(false);
    expect(idle.reason).toBe("none");
    const stillIdle = scheduler.tick(2.9);
    expect(stillIdle.shouldSend).toBe(false);
  });

  function drain(scheduler: PromptScheduler, t: number): void {
    // Consume every event whose send window has opened at or before `t`.
    while (true) {
      const before = scheduler.nextSendTime();
      const tick = scheduler.tick(t);
      const after = scheduler.nextSendTime();
      if (!tick.shouldSend || before === after) break;
    }
  }

  it("fires the 41.92s peak event exactly when its send window opens (35.42s)", () => {
    expect(firstSendTimeForEvent(41.92, 18.96, 6500, "energy-jump")).toBeCloseTo(
      35.42,
      5,
    );
    const scheduler = new PromptScheduler(score, 6500);
    scheduler.tick(0);
    drain(scheduler, 30);
    const before = scheduler.tick(35.4);
    expect(before.shouldSend).toBe(false);
    const fire = scheduler.tick(35.42);
    expect(fire.shouldSend).toBe(true);
    expect(fire.reason).toBe("event");
    expect(fire.event?.time).toBe(41.92);
  });

  it("does not resend the same event after it has been fired", () => {
    const scheduler = new PromptScheduler(score, 6500);
    scheduler.tick(0);
    drain(scheduler, 35.42);
    const later = scheduler.tick(36);
    expect(later.shouldSend).toBe(false);
  });

  it("nextSendTime advances past events already fired", () => {
    const scheduler = new PromptScheduler(score, 6500);
    scheduler.tick(0);
    const before = scheduler.nextSendTime();
    drain(scheduler, 35.42);
    const after = scheduler.nextSendTime();
    expect(after).not.toBe(before);
  });

  it("seek(t) resets the cursor and re-emits an opening at the new position", () => {
    const scheduler = new PromptScheduler(score, 6500);
    scheduler.tick(0);
    scheduler.tick(35.42);
    const seeked = scheduler.seek(40);
    expect(seeked.shouldSend).toBe(true);
    expect(seeked.reason).toBe("opening");
  });

  it("adopts an updated lookahead mid-song", () => {
    const scheduler = new PromptScheduler(score, 6500);
    scheduler.setLookaheadMs(5000);
    expect(scheduler.lookaheadMillis).toBe(5000);
    expect(firstSendTimeForEvent(41.92, 18.96, 5000)).toBeCloseTo(36.92, 5);
  });
});
