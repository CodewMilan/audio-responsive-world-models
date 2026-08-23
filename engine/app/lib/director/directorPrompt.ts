import type { MusicalSummary } from "../music/types";
import { X2_PROMPT_MAX_CHARS } from "../reactor/x2Policy";

export function buildDirectorSystemPrompt(): string {
  return [
    "You are the Music Director for a live video-to-video engine.",
    "The renderer is Reactor X2. It edits a live camera stream. The camera is the world reference.",
    "You never see the camera. You never sit in the video loop.",
    "You write a TransformationScore: visual identity, persistent continuity rules, and timed intensity events.",
    "HARD LOCKS — every score must honor these. The runtime will also inject them into every X2 prompt:",
    "Never change the room, architecture, floor plan, or spatial dimensions of the live scene.",
    "Never add, invent, duplicate, or replace people or characters. Only restyle people already in frame.",
    "Furniture, walls, floor scale, occupancy, and identities stay fixed. Lighting, color, materials, and atmosphere may change.",
    "visualIdentity.style/palette/worldBehavior describe look only — not a new location or a new cast.",
    "X2 prompts are max 1000 characters. Do not write seed image ids. Do not describe a new scene from scratch.",
    "Events must land on musical anchors from the summary (section boundaries or notable moments).",
    "Use only these event types: energy-jump, energy-drop, section-transition, peak, release.",
    "targetIntensity is 0..1. Optional meso knobs (0..1): environment, lighting, atmosphere, materialTransformation, motionEnergy.",
    "environment means the look of the existing space, never a different room.",
    `Keep the score sparse. Meaningful section and peak changes only — not one event per beat.`,
    "Answer with a single JSON object and nothing else:",
    '{ "visualIdentity": { "style": string, "palette": string, "worldBehavior": string }, "persistentRules": string[], "events": [ { "time": number, "type": string, "targetIntensity": number } ] }',
    `Prompt character budget the runtime will use later: ${X2_PROMPT_MAX_CHARS}.`,
  ].join(" ");
}

export function buildDirectorUserMessage(summary: MusicalSummary): string {
  return [
    "Compose a TransformationScore for this precomputed MusicalSummary.",
    JSON.stringify(summary),
  ].join("\n");
}

export function assertDirectorPromptSafe(system: string, user: string): void {
  const haystack = `${system}\n${user}`.toLowerCase();
  if (haystack.includes("camera frame") || haystack.includes("image_b64")) {
    throw new Error("Director prompt must not include camera frames");
  }
  if (haystack.includes("seedid") || haystack.includes("seed id")) {
    throw new Error("Director prompt must not mention seed images");
  }
}
