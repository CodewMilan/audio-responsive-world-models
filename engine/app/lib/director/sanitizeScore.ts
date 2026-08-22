import type { MusicalSummary } from "../music/types";
import {
  DirectorError,
  REQUIRED_PERSISTENT_RULES,
  SCORE_EVENT_TYPES,
  type ScoreEvent,
  type ScoreEventType,
  type TransformationScore,
  type VisualIdentity,
} from "./types";

export const ANCHOR_SNAP_TOLERANCE_SEC = 1;
export const MIN_EVENT_GAP_SEC = 2;

export function collectAnchors(summary: MusicalSummary): number[] {
  const anchors = new Set<number>();
  for (const section of summary.sections) {
    anchors.add(section.start);
    anchors.add(section.end);
  }
  for (const moment of summary.notableMoments) anchors.add(moment.time);
  return [...anchors].sort((a, b) => a - b);
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

function optionalUnit(raw: unknown): number | undefined {
  if (typeof raw !== "number" || !Number.isFinite(raw)) return undefined;
  return clamp01(raw);
}

function parseType(raw: unknown): ScoreEventType | null {
  return typeof raw === "string" &&
    (SCORE_EVENT_TYPES as readonly string[]).includes(raw)
    ? (raw as ScoreEventType)
    : null;
}

function parseIdentity(raw: unknown): VisualIdentity {
  const obj = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const style =
    typeof obj.style === "string" && obj.style.trim()
      ? obj.style.trim()
      : "dreamlike neon surrealism";
  const palette =
    typeof obj.palette === "string" && obj.palette.trim()
      ? obj.palette.trim()
      : "cyan, violet, silver";
  const worldBehavior =
    typeof obj.worldBehavior === "string" && obj.worldBehavior.trim()
      ? obj.worldBehavior.trim()
      : "reality gradually becomes fluid";
  return { style, palette, worldBehavior };
}

function mergeRules(raw: unknown): string[] {
  const extra = Array.isArray(raw)
    ? raw.filter((item): item is string => typeof item === "string" && item.trim().length > 0)
        .map((item) => item.trim())
    : [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const rule of [...REQUIRED_PERSISTENT_RULES, ...extra]) {
    const key = rule.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(rule);
  }
  return out;
}

function snapToAnchor(time: number, anchors: number[]): number | null {
  if (anchors.length === 0) return null;
  let best = anchors[0]!;
  for (const anchor of anchors) {
    if (Math.abs(anchor - time) < Math.abs(best - time)) best = anchor;
  }
  if (Math.abs(best - time) > ANCHOR_SNAP_TOLERANCE_SEC) return null;
  return best;
}

export function sanitizeScore(
  raw: unknown,
  summary: MusicalSummary,
): TransformationScore {
  if (!raw || typeof raw !== "object") {
    throw new DirectorError("Director output is not a JSON object");
  }
  const obj = raw as Record<string, unknown>;
  const anchors = collectAnchors(summary);
  const rawEvents = Array.isArray(obj.events) ? obj.events : [];

  const events: ScoreEvent[] = [];
  for (const item of rawEvents) {
    if (!item || typeof item !== "object") continue;
    const event = item as Record<string, unknown>;
    const type = parseType(event.type);
    const time = Number(event.time);
    if (!type || !Number.isFinite(time)) continue;
    if (time < 0 || time > summary.durationSec + 1e-6) continue;
    const snapped = snapToAnchor(time, anchors);
    if (snapped === null) continue;

    events.push({
      time: snapped,
      type,
      targetIntensity: clamp01(Number(event.targetIntensity)),
      environment: optionalUnit(event.environment),
      lighting: optionalUnit(event.lighting),
      atmosphere: optionalUnit(event.atmosphere),
      materialTransformation: optionalUnit(event.materialTransformation),
      motionEnergy: optionalUnit(event.motionEnergy),
    });
  }

  events.sort((a, b) => a.time - b.time);

  const spaced: ScoreEvent[] = [];
  for (const event of events) {
    const prev = spaced[spaced.length - 1];
    if (prev && event.time - prev.time < MIN_EVENT_GAP_SEC) continue;
    spaced.push(event);
  }

  const opening = summary.sections[0]?.start ?? 0;
  if (spaced.length === 0 || Math.abs(spaced[0]!.time - opening) > 0.5) {
    spaced.unshift({
      time: opening,
      type: "section-transition",
      targetIntensity: clamp01(summary.sections[0]?.energyMean ?? 0.25),
    });
  } else {
    spaced[0] = { ...spaced[0]!, time: opening };
  }

  return {
    visualIdentity: parseIdentity(obj.visualIdentity),
    persistentRules: mergeRules(obj.persistentRules),
    events: spaced,
  };
}
