import type { ScoreEvent, TransformationScore } from "../director/types";

export const DEFAULT_LOOKAHEAD_MS = 6500;
export const INTENSITY_QUANTUM = 0.08;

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
};

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

export function quantizeUnit(value: number, quantum = INTENSITY_QUANTUM): number {
  if (quantum <= 0) return clamp01(value);
  return clamp01(Math.round(clamp01(value) / quantum) * quantum);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * clamp01(t);
}

function eventKnob(event: ScoreEvent, key: keyof ScoreEvent, fallback: number): number {
  const value = event[key];
  return typeof value === "number" ? clamp01(value) : fallback;
}

function toPartialState(
  event: ScoreEvent,
  identity: TransformationScore["visualIdentity"],
  rules: string[],
): Omit<VisualState, "approaching" | "lastEvent"> {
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

export function rampWindow(
  previousTime: number,
  eventTime: number,
  lookaheadSec: number,
): { start: number; end: number } {
  return {
    start: Math.max(previousTime, eventTime - lookaheadSec),
    end: eventTime,
  };
}

/**
 * Visual state at song time `t`. Transitions begin `lookaheadSec` before
 * each event so X2's delayed generation lands on the musical moment.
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
    };
  }

  let from = first;
  let to = first;
  for (let i = 1; i < events.length; i++) {
    const event = events[i]!;
    const prev = events[i - 1]!;
    if (t + 1e-9 >= event.time - lookaheadSec) {
      from = prev;
      to = event;
    }
  }

  const { start, end } = rampWindow(from.time, to.time, lookaheadSec);
  const span = Math.max(end - start, 1e-6);
  const progress = to === from ? 1 : clamp01((t - start) / span);
  const a = toPartialState(from, identity, rules);
  const b = toPartialState(to, identity, rules);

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
    approaching: progress < 1 && to !== from ? to : null,
    lastEvent: progress >= 1 ? to : from,
  };
}

/** Local micro modulation — never a reason to call X2 by itself. */
export function applyBeatPulse(state: VisualState, amount = 0.06): VisualState {
  return {
    ...state,
    motionEnergy: clamp01(state.motionEnergy + amount),
  };
}
