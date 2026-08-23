import type { ScoreEvent, TransformationScore } from "../director/types";
import { compilePrompt } from "./promptCompiler";
import {
  DEFAULT_LOOKAHEAD_MS,
  PEAK_HOLD_SEC,
  visualStateAt,
  type VisualState,
} from "./visualState";

/**
 * Event-only scheduler.
 *
 * Prompts are only sent at score-event boundaries (offset by lookahead so X2's
 * pipeline latency lands the visual change on the musical moment). Between
 * events, X2 is left alone — no continuous prompt drip, no dedupe games.
 *
 * At each boundary the caller is expected to hard-`reset()` X2 before the new
 * `setPrompt(...)`, so accumulated latent context is cleared and drift /
 * hallucination cannot compound.
 */

export type SchedulerReason = "opening" | "event" | "none";

export type SchedulerTick = {
  time: number;
  prompt: string;
  shouldSend: boolean;
  event: ScoreEvent | null;
  reason: SchedulerReason;
  state: VisualState;
};

function eventEnd(event: ScoreEvent): number {
  return event.type === "peak" ? event.time + PEAK_HOLD_SEC : event.time;
}

/**
 * Wall-clock time at which the prompt for `event` should be sent so that,
 * after lookahead, the visual change lands on `event.time`.
 * Clamped so we never overlap the previous event's hold window.
 */
export function firstSendTimeForEvent(
  eventTime: number,
  previousEventTime: number,
  lookaheadMs = DEFAULT_LOOKAHEAD_MS,
  previousType?: ScoreEvent["type"],
): number {
  const lookaheadSec = lookaheadMs / 1000;
  const hold = previousType === "peak" ? PEAK_HOLD_SEC : 0;
  return Math.max(previousEventTime + hold, eventTime - lookaheadSec);
}

function sendTimes(events: ScoreEvent[], lookaheadSec: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < events.length; i++) {
    const ev = events[i]!;
    const prev = events[i - 1];
    const prevEnd = prev ? eventEnd(prev) : 0;
    out.push(Math.max(prevEnd, ev.time - lookaheadSec));
  }
  return out;
}

export class PromptScheduler {
  private nextIdx = 0;
  private openingFired = false;
  private lookaheadMs: number;
  private cachedSendTimes: number[];

  constructor(
    private readonly score: TransformationScore,
    lookaheadMs = DEFAULT_LOOKAHEAD_MS,
  ) {
    this.lookaheadMs = lookaheadMs;
    this.cachedSendTimes = sendTimes(score.events, lookaheadMs / 1000);
  }

  get lookaheadMillis(): number {
    return this.lookaheadMs;
  }

  get lookaheadSeconds(): number {
    return this.lookaheadMs / 1000;
  }

  setLookaheadMs(ms: number): void {
    if (!Number.isFinite(ms) || ms <= 0) return;
    this.lookaheadMs = ms;
    this.cachedSendTimes = sendTimes(this.score.events, ms / 1000);
  }

  /** The next scheduled send time (song seconds), or null if score is done. */
  nextSendTime(): number | null {
    return this.cachedSendTimes[this.nextIdx] ?? null;
  }

  /** Read-only preview at time `t`. Never mutates cursor. */
  preview(t: number): SchedulerTick {
    const state = visualStateAt(this.score, t, this.lookaheadMs);
    return {
      time: t,
      prompt: compilePrompt(state),
      shouldSend: false,
      event: null,
      reason: "none",
      state,
    };
  }

  /**
   * Advance to song time `t`. Returns a send instruction only when a boundary
   * has just been crossed. First-ever tick after construction/seek always
   * emits an "opening" prompt so X2 has a baseline for the current section.
   */
  tick(t: number): SchedulerTick {
    if (!this.openingFired) {
      this.openingFired = true;
      // Any event whose send window has already opened by `t` is folded
      // into this opening prompt so we don't immediately double-fire.
      while (
        this.nextIdx < this.cachedSendTimes.length &&
        t + 1e-9 >= this.cachedSendTimes[this.nextIdx]!
      ) {
        this.nextIdx++;
      }
      const state = visualStateAt(this.score, t, this.lookaheadMs);
      return {
        time: t,
        prompt: compilePrompt(state),
        shouldSend: true,
        event: null,
        reason: "opening",
        state,
      };
    }

    while (
      this.nextIdx < this.cachedSendTimes.length &&
      t + 1e-9 >= this.cachedSendTimes[this.nextIdx]!
    ) {
      const event = this.score.events[this.nextIdx]!;
      const sendAt = this.cachedSendTimes[this.nextIdx]!;
      this.nextIdx++;
      const state = visualStateAt(
        this.score,
        Math.max(sendAt, t),
        this.lookaheadMs,
      );
      return {
        time: t,
        prompt: compilePrompt(state),
        shouldSend: true,
        event,
        reason: "event",
        state,
      };
    }

    const state = visualStateAt(this.score, t, this.lookaheadMs);
    return {
      time: t,
      prompt: compilePrompt(state),
      shouldSend: false,
      event: null,
      reason: "none",
      state,
    };
  }

  seek(t: number): SchedulerTick {
    this.openingFired = false;
    this.nextIdx = 0;
    while (
      this.nextIdx < this.cachedSendTimes.length &&
      this.cachedSendTimes[this.nextIdx]! + 1e-9 < t
    ) {
      this.nextIdx++;
    }
    return this.tick(t);
  }
}
