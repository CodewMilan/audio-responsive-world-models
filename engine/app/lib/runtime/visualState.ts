import type {
  ScoreEvent,
  ScoreTransition,
  TransformationScore,
} from "../director/types";
import { clamp01, easeOutPeak, lerp, peakEase, smoothstep } from "./easing";

export const DEFAULT_LOOKAHEAD_MS = 6500;
export const INTENSITY_QUANTUM = 0.08;
export const PEAK_HOLD_SEC = 2;

export type VisualPhase =
  | "hold"
  | "approach"
  | "peak-prep"
  | "peak"
  | "release";

export type VisualState = {
  style: string;
  palette: string;
  worldBehavior: string;
  intensity: number;
  environment: number;
  lighting: number;
  atmosphere: number;
  materialTransformation: number;
  motionEnergy: number;
  persistentRules: string[];
  approaching: ScoreEvent | null;
  lastEvent: ScoreEvent | null;
  phase: VisualPhase;
  rampProgress: number;
  /** Seed currently conditioning the render (the event in force, not the
   *  one being approached — the seed swaps at the boundary, not during
   *  the ramp). */
  seedId: string | null;
  transition: ScoreTransition;
};

export function quantizeUnit(value: number, quantum = INTENSITY_QUANTUM): number {
  if (quantum <= 0) return clamp01(value);
  return clamp01(Math.round(clamp01(value) / quantum) * quantum);
}

function eventKnob(event: ScoreEvent, key: keyof ScoreEvent, fallback: number): number {
  const value = event[key];
  return typeof value === "number" ? clamp01(value) : fallback;
}

function toPartialState(
  event: ScoreEvent,
  identity: TransformationScore["visualIdentity"],
  rules: string[],
): Omit<
  VisualState,
  | "approaching"
  | "lastEvent"
  | "phase"
  | "rampProgress"
  | "seedId"
  | "transition"
> {
  const intensity = clamp01(event.targetIntensity);
  return {
    style: identity.style,
    palette: identity.palette,
    worldBehavior: identity.worldBehavior,
    intensity,
    environment: eventKnob(event, "environment", intensity),
    lighting: eventKnob(event, "lighting", intensity),
    atmosphere: eventKnob(event, "atmosphere", intensity),
    materialTransformation: eventKnob(event, "materialTransformation", intensity * 0.8),
    motionEnergy: eventKnob(event, "motionEnergy", intensity * 0.6),
    persistentRules: rules,
  };
}

function previousHoldEnd(event: ScoreEvent): number {
  return event.type === "peak" ? event.time + PEAK_HOLD_SEC : event.time;
}

export function rampWindow(
  previousTime: number,
  eventTime: number,
  lookaheadSec: number,
  previousType?: ScoreEvent["type"],
): { start: number; end: number } {
  const hold = previousType === "peak" ? PEAK_HOLD_SEC : 0;
  return {
    start: Math.max(previousTime + hold, eventTime - lookaheadSec),
    end: eventTime,
  };
}

export function easeForEvent(type: ScoreEvent["type"], linear: number): number {
  if (type === "peak") return peakEase(linear);
  if (type === "release" || type === "energy-drop") return easeOutPeak(linear);
  return smoothstep(linear);
}

function phaseFor(
  to: ScoreEvent,
  from: ScoreEvent,
  progress: number,
  approaching: ScoreEvent | null,
): VisualPhase {
  if (approaching?.type === "peak") {
    return progress >= 0.85 ? "peak-prep" : "approach";
  }
  if (to.type === "peak" && progress >= 1) return "peak";
  if (to.type === "release" || to.type === "energy-drop") return "release";
  if (approaching) return "approach";
  if (from.type === "peak") return "peak";
  return "hold";
}

/**
 * Visual state at song time `t`. Transitions begin `lookaheadSec` before
 * each event so X2's delayed generation lands on the musical moment.
 * Peaks ease in and hold so the hit does not immediately decay.
 */
export function visualStateAt(
  score: TransformationScore,
  t: number,
  lookaheadMs = DEFAULT_LOOKAHEAD_MS,
): VisualState {
  const events = score.events;
  const identity = score.visualIdentity;
  const rules = score.persistentRules;
  const lookaheadSec = lookaheadMs / 1000;
  const first = events[0];

  if (!first) {
    return {
      ...toPartialState(
        { time: 0, type: "section-transition", targetIntensity: 0.25 },
        identity,
        rules,
      ),
      approaching: null,
      lastEvent: null,
      phase: "hold",
      rampProgress: 1,
      seedId: null,
      transition: "morph",
    };
  }

  let from = first;
  let to = first;
  for (let i = 1; i < events.length; i++) {
    const event = events[i]!;
    const prev = events[i - 1]!;
    const holdEnd = previousHoldEnd(prev);
    const start = Math.max(holdEnd, event.time - lookaheadSec);
    if (t + 1e-9 >= start) {
      from = prev;
      to = event;
    }
  }

  const { start, end } = rampWindow(from.time, to.time, lookaheadSec, from.type);
  const span = Math.max(end - start, 1e-6);
  const linear = to === from ? 1 : clamp01((t - start) / span);
  const progress = to === from ? 1 : easeForEvent(to.type, linear);
  const a = toPartialState(from, identity, rules);
  const b = toPartialState(to, identity, rules);
  const approaching = progress < 1 && to !== from ? to : null;

  return {
    style: identity.style,
    palette: identity.palette,
    worldBehavior: identity.worldBehavior,
    intensity: lerp(a.intensity, b.intensity, progress),
    environment: lerp(a.environment, b.environment, progress),
    lighting: lerp(a.lighting, b.lighting, progress),
    atmosphere: lerp(a.atmosphere, b.atmosphere, progress),
    materialTransformation: lerp(
      a.materialTransformation,
      b.materialTransformation,
      progress,
    ),
    motionEnergy: lerp(a.motionEnergy, b.motionEnergy, progress),
    persistentRules: rules,
    approaching,
    lastEvent: progress >= 1 ? to : from,
    phase: phaseFor(to, from, linear, approaching),
    rampProgress: linear,
    // The reference image is swapped at the same moment the prompt is
    // sent — one lookahead ahead of the event — so that both land on the
    // beat together. The state therefore describes the event being
    // approached, not the one we are leaving.
    seedId: (approaching ?? to).seedId ?? from.seedId ?? null,
    transition: (approaching ?? to).transition ?? "morph",
  };
}

/** Local micro modulation — never a reason to call X2 by itself. */
export function applyBeatPulse(state: VisualState, amount = 0.06): VisualState {
  return {
    ...state,
    motionEnergy: clamp01(state.motionEnergy + amount),
  };
}
