import type { MusicalSummary } from "../music/types";
import { resolveSeedId, type SeedEntry } from "../seeds/types";
import {
  DirectorError,
  REQUIRED_PERSISTENT_RULES,
  SCORE_EVENT_TYPES,
  type ScoreEvent,
  type ScoreEventType,
  type ScoreTransition,
  type SeedRef,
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

/** Impacts default to a hard cut; everything else morphs. */
function parseTransition(raw: unknown, type: ScoreEventType): ScoreTransition {
  if (raw === "cut" || raw === "morph") return raw;
  return type === "peak" || type === "energy-jump" || type === "energy-drop"
    ? "cut"
    : "morph";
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
  catalog: SeedEntry[] = [],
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
      seedId: typeof event.seedId === "string" ? event.seedId : undefined,
      transition: parseTransition(event.transition, type),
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
      seedId: spaced[0]?.seedId,
      transition: "cut",
    });
  } else {
    spaced[0] = { ...spaced[0]!, time: opening, transition: "cut" };
  }

  // Repair every seedId against the catalog, carrying the previous seed
  // forward so an unresolvable id becomes continuity, not a random jump.
  let previousSeedId: string | null = null;
  for (let i = 0; i < spaced.length; i++) {
    const resolved = resolveSeedId(spaced[i]!.seedId, catalog, previousSeedId);
    if (resolved === null) {
      delete spaced[i]!.seedId;
      continue;
    }
    spaced[i] = { ...spaced[i]!, seedId: resolved };
    previousSeedId = resolved;
  }

  // A "cut" that does not actually change the seed is really a morph.
  // Only meaningful when seeds exist at all — without a catalog the
  // transition keeps its semantic value from the event type.
  for (let i = 1; i < spaced.length; i++) {
    const seed = spaced[i]!.seedId;
    if (
      seed !== undefined &&
      spaced[i]!.transition === "cut" &&
      seed === spaced[i - 1]!.seedId
    ) {
      spaced[i] = { ...spaced[i]!, transition: "morph" };
    }
  }

  const seeds: SeedRef[] = [];
  for (const event of spaced) {
    if (!event.seedId || seeds.some((s) => s.id === event.seedId)) continue;
    const entry = catalog.find((s) => s.id === event.seedId);
    if (!entry) continue;
    seeds.push({
      id: entry.id,
      category: entry.category,
      oneLiner: entry.oneLiner,
      imageUrl: `/api/seeds/image?id=${encodeURIComponent(entry.id)}`,
    });
  }

  return {
    visualIdentity: parseIdentity(obj.visualIdentity),
    persistentRules: mergeRules(obj.persistentRules),
    events: spaced,
    seeds,
  };
}
