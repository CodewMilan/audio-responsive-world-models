import type { TransformationScore } from "../director/types";
import { shouldSendPrompt } from "../reactor/x2Policy";
import { compilePrompt } from "./promptCompiler";
import {
  DEFAULT_LOOKAHEAD_MS,
  applyBeatPulse,
  visualStateAt,
  type VisualState,
} from "./visualState";

export type SchedulerTick = {
  time: number;
  state: VisualState;
  prompt: string;
  shouldSend: boolean;
};

export class PromptScheduler {
  private lastPrompt: string | null = null;
  private lastTime = 0;

  constructor(
    private readonly score: TransformationScore,
    private readonly lookaheadMs = DEFAULT_LOOKAHEAD_MS,
  ) {}

  get lookaheadSeconds(): number {
    return this.lookaheadMs / 1000;
  }

  tick(timeSec: number): SchedulerTick {
    this.lastTime = timeSec;
    const state = visualStateAt(this.score, timeSec, this.lookaheadMs);
    const prompt = compilePrompt(state);
    const shouldSend = shouldSendPrompt(this.lastPrompt, prompt);
    if (shouldSend) this.lastPrompt = prompt;
    return { time: timeSec, state, prompt, shouldSend };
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
    };
  }

  seek(timeSec: number): SchedulerTick {
    this.lastPrompt = null;
    return this.tick(timeSec);
  }
}

export function firstSendTimeForEvent(
  eventTime: number,
  previousEventTime: number,
  lookaheadMs = DEFAULT_LOOKAHEAD_MS,
): number {
  return Math.max(previousEventTime, eventTime - lookaheadMs / 1000);
}
