import type { TransformationScore } from "../director/types";
import { shouldSendPrompt } from "../reactor/x2Policy";
import { compilePrompt } from "./promptCompiler";
import {
  DEFAULT_LOOKAHEAD_MS,
  applyBeatPulse,
  visualStateAt,
  type VisualState,
} from "./visualState";

export const MIN_PROMPT_INTERVAL_MS = 400;
export const PEAK_CHECKPOINTS = [0, 0.5, 0.85, 1] as const;

export type SchedulerTick = {
  time: number;
  state: VisualState;
  prompt: string;
  shouldSend: boolean;
  reason: "change" | "peak-checkpoint" | "none";
};

export function peakCheckpoint(progress: number): number | null {
  if (progress < 0) return null;
  for (let i = PEAK_CHECKPOINTS.length - 1; i >= 0; i--) {
    if (progress + 1e-9 >= PEAK_CHECKPOINTS[i]!) return i;
  }
  return null;
}

export class PromptScheduler {
  private lastPrompt: string | null = null;
  private lastTime = 0;
  private lastSendMs = Number.NEGATIVE_INFINITY;
  private lastPeakKey: string | null = null;
  private lookaheadMs: number;

  constructor(
    private readonly score: TransformationScore,
    lookaheadMs = DEFAULT_LOOKAHEAD_MS,
  ) {
    this.lookaheadMs = lookaheadMs;
  }

  get lookaheadSeconds(): number {
    return this.lookaheadMs / 1000;
  }

  get lookaheadMillis(): number {
    return this.lookaheadMs;
  }

  setLookaheadMs(ms: number): void {
    if (!Number.isFinite(ms) || ms <= 0) return;
    this.lookaheadMs = ms;
  }

  tick(timeSec: number, nowMs = timeSec * 1000): SchedulerTick {
    this.lastTime = timeSec;
    const state = visualStateAt(this.score, timeSec, this.lookaheadMs);
    const prompt = compilePrompt(state);
    const changed = shouldSendPrompt(this.lastPrompt, prompt);
    const peakKey = peakSendKey(state);
    const isNewPeakCheckpoint =
      peakKey !== null && peakKey !== this.lastPeakKey;
    const spaced = nowMs - this.lastSendMs >= MIN_PROMPT_INTERVAL_MS;
    const shouldSend =
      (changed || isNewPeakCheckpoint) &&
      shouldSendPrompt(this.lastPrompt, prompt) &&
      (this.lastPrompt === null || spaced || isNewPeakCheckpoint);

    if (shouldSend) {
      this.lastPrompt = prompt;
      this.lastSendMs = nowMs;
      if (peakKey) this.lastPeakKey = peakKey;
      return {
        time: timeSec,
        state,
        prompt,
        shouldSend: true,
        reason: isNewPeakCheckpoint ? "peak-checkpoint" : "change",
      };
    }

    if (peakKey) this.lastPeakKey = peakKey;
    return { time: timeSec, state, prompt, shouldSend: false, reason: "none" };
  }

  /**
   * Beat / micro modulation updates local motion only.
   * The compiled prompt is quantized, so this must not send to X2.
   */
  pulse(timeSec = this.lastTime): SchedulerTick {
    const state = applyBeatPulse(visualStateAt(this.score, timeSec, this.lookaheadMs));
    const prompt = compilePrompt(state);
    return {
      time: timeSec,
      state,
      prompt,
      shouldSend: false,
      reason: "none",
    };
  }

  seek(timeSec: number): SchedulerTick {
    this.lastPrompt = null;
    this.lastSendMs = Number.NEGATIVE_INFINITY;
    this.lastPeakKey = null;
    return this.tick(timeSec);
  }
}

function peakSendKey(state: VisualState): string | null {
  const event = state.approaching ?? (state.phase === "peak" ? state.lastEvent : null);
  if (!event || event.type !== "peak") return null;
  const checkpoint = peakCheckpoint(state.rampProgress);
  if (checkpoint === null) return null;
  return `${event.time}:${checkpoint}`;
}

export function firstSendTimeForEvent(
  eventTime: number,
  previousEventTime: number,
  lookaheadMs = DEFAULT_LOOKAHEAD_MS,
): number {
  return Math.max(previousEventTime, eventTime - lookaheadMs / 1000);
}
