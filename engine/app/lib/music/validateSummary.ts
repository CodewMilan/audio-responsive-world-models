import {
  SummaryError,
  type BrightnessLabel,
  type HarmonicPercussiveBalance,
  type KeyMode,
  type MusicalSummary,
  type NotableKind,
  type NotableMoment,
  type SectionDigest,
  type SectionDominance,
  type SectionTrend,
  type SpectralMotion,
  type SpectralWidth,
} from "./types";

const KEY_MODES = new Set<KeyMode>(["major", "minor", "unknown"]);
const BRIGHTNESS = new Set<BrightnessLabel>([
  "dark",
  "warm",
  "bright",
  "brilliant",
]);
const HP_BALANCE = new Set<HarmonicPercussiveBalance>([
  "harmonic-dominant",
  "balanced",
  "percussion-driven",
]);
const MOTION = new Set<SpectralMotion>(["static", "flowing", "restless"]);
const WIDTH = new Set<SpectralWidth>(["narrow", "full", "wide"]);
const TRENDS = new Set<SectionTrend>(["building", "steady", "dropping"]);
const DOMINANCE = new Set<SectionDominance>([
  "drum-heavy",
  "bass-driven",
  "vocal-led",
  "sparse",
  "balanced",
]);
const MOMENT_KINDS = new Set<NotableKind>([
  "energy-jump",
  "energy-drop",
  "loudest",
  "novelty-peak",
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function requireString(obj: Record<string, unknown>, key: string): string {
  const value = obj[key];
  if (typeof value !== "string" || !value.trim()) {
    throw new SummaryError(`Missing or empty string: ${key}`);
  }
  return value.trim();
}

function requireNumber(obj: Record<string, unknown>, key: string): number {
  const value = obj[key];
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new SummaryError(`Missing or invalid number: ${key}`);
  }
  return value;
}

function requireUnitInterval(obj: Record<string, unknown>, key: string): number {
  const value = requireNumber(obj, key);
  if (value < 0 || value > 1) {
    throw new SummaryError(`${key} must be between 0 and 1`);
  }
  return value;
}

function requireOneOf<T extends string>(
  obj: Record<string, unknown>,
  key: string,
  allowed: Set<T>,
): T {
  const value = requireString(obj, key);
  if (!allowed.has(value as T)) {
    throw new SummaryError(`Invalid ${key}: ${value}`);
  }
  return value as T;
}

function parseSection(
  raw: unknown,
  index: number,
  durationSec: number,
): SectionDigest {
  if (!isRecord(raw)) {
    throw new SummaryError(`sections[${index}] is not an object`);
  }
  const start = requireNumber(raw, "start");
  const end = requireNumber(raw, "end");
  if (start < 0 || end > durationSec + 1e-6 || start >= end) {
    throw new SummaryError(
      `sections[${index}] range ${start}–${end} is invalid for duration ${durationSec}`,
    );
  }
  return {
    start,
    end,
    label: requireString(raw, "label"),
    energyMean: requireUnitInterval(raw, "energyMean"),
    energyPeak: requireUnitInterval(raw, "energyPeak"),
    brightness: requireUnitInterval(raw, "brightness"),
    onsetRate: requireNumber(raw, "onsetRate"),
    trend: requireOneOf(raw, "trend", TRENDS),
    dominance: requireOneOf(raw, "dominance", DOMINANCE),
  };
}

function parseMoment(
  raw: unknown,
  index: number,
  durationSec: number,
): NotableMoment {
  if (!isRecord(raw)) {
    throw new SummaryError(`notableMoments[${index}] is not an object`);
  }
  const time = requireNumber(raw, "time");
  if (time < 0 || time > durationSec + 1e-6) {
    throw new SummaryError(
      `notableMoments[${index}] time ${time} is outside duration ${durationSec}`,
    );
  }
  return {
    time,
    kind: requireOneOf(raw, "kind", MOMENT_KINDS),
    strength: requireUnitInterval(raw, "strength"),
  };
}

export function parseMusicalSummary(raw: unknown): MusicalSummary {
  if (!isRecord(raw)) {
    throw new SummaryError("Summary must be a JSON object");
  }

  const durationSec = requireNumber(raw, "durationSec");
  if (durationSec <= 0) {
    throw new SummaryError("durationSec must be > 0");
  }

  const bpm = raw.bpm;
  if (bpm !== null && (typeof bpm !== "number" || !Number.isFinite(bpm) || bpm <= 0)) {
    throw new SummaryError("bpm must be a positive number or null");
  }

  if (!Array.isArray(raw.sections) || raw.sections.length === 0) {
    throw new SummaryError("sections must be a non-empty array");
  }
  if (!Array.isArray(raw.notableMoments)) {
    throw new SummaryError("notableMoments must be an array");
  }

  const sections = raw.sections
    .map((section, i) => parseSection(section, i, durationSec))
    .sort((a, b) => a.start - b.start);

  const notableMoments = raw.notableMoments
    .map((moment, i) => parseMoment(moment, i, durationSec))
    .sort((a, b) => a.time - b.time);

  return {
    songId: requireString(raw, "songId"),
    durationSec,
    bpm,
    beatConfidence: requireUnitInterval(raw, "beatConfidence"),
    keyEstimate: requireString(raw, "keyEstimate"),
    keyMode: requireOneOf(raw, "keyMode", KEY_MODES),
    harmonicCharacter: requireString(raw, "harmonicCharacter"),
    brightnessLabel: requireOneOf(raw, "brightnessLabel", BRIGHTNESS),
    harmonicPercussiveBalance: requireOneOf(
      raw,
      "harmonicPercussiveBalance",
      HP_BALANCE,
    ),
    spectralMotion: requireOneOf(raw, "spectralMotion", MOTION),
    spectralWidth: requireOneOf(raw, "spectralWidth", WIDTH),
    sections,
    notableMoments,
  };
}
