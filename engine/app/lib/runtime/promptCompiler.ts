import { NO_HUMANS_INLINE, withNoHumans } from "../reactor/noHumans";
import { sourceAnchorBlock } from "../reactor/sourceAnchor";
import { X2_PROMPT_MAX_CHARS, clampPrompt } from "../reactor/x2Policy";
import { quantizeUnit, type VisualState } from "./visualState";

function intensityWord(state: VisualState): string {
  if (state.phase === "peak" || state.intensity >= 0.98) {
    return "at the musical peak — hold maximum transformation";
  }
  if (state.phase === "peak-prep" || state.intensity >= 0.9) {
    return "final peak preparation";
  }
  if (state.intensity >= 0.7) return "building toward a peak";
  if (state.intensity >= 0.45) return "deepening the established transformation";
  return "holding a light transformation";
}

function deltaSentence(state: VisualState): string {
  const event = state.approaching;
  if (state.phase === "peak") {
    return "Hold the peak look; do not decay or invent a new scene.";
  }
  if (event?.type === "peak" && state.phase === "peak-prep") {
    return "Commit to the peak: maximum luminous color, reflective materials, and motion energy on the existing empty room only.";
  }
  if (event?.type === "peak") {
    return "Increase luminous color, reflective materials, and motion energy on the existing empty scene as the music reaches its peak.";
  }
  if (event?.type === "energy-jump") {
    return "Lift lighting and atmospheric color; keep the room and its dimensions unchanged.";
  }
  if (event?.type === "energy-drop" || event?.type === "release") {
    return "Ease luminous intensity and motion energy; do not change the room.";
  }
  if (event?.type === "section-transition") {
    return "Evolve the current look into the next section without changing the room.";
  }
  return "Continue restyling the same empty room. Do not invent a new location.";
}

/**
 * How hard the seed image is allowed to push. X2 has no image_strength
 * knob, so the blend is steered in language: cuts read as a decisive
 * re-skin, morphs as a gentle drift, and the live geometry always wins.
 */
function seedSentence(state: VisualState): string {
  if (!state.seedId) return "";
  if (state.transition === "cut") {
    return "Adopt the reference image's palette, light quality, and material feel decisively, but keep the real room's geometry, surfaces, and layout exactly as the camera shows them.";
  }
  return "Let the reference image's palette and light continue to tint the real room subtly; geometry and layout stay exactly as the camera shows them.";
}

export function compilePrompt(state: VisualState): string {
  const intensity = quantizeUnit(state.intensity);
  const lighting = quantizeUnit(state.lighting);
  const atmosphere = quantizeUnit(state.atmosphere);
  const environment = quantizeUnit(state.environment);
  const material = quantizeUnit(state.materialTransformation);
  const motion = quantizeUnit(state.motionEnergy);

  const invariants = sourceAnchorBlock();

  const current = [
    `Current look: ${state.style}; palette ${state.palette}.`,
    `${state.worldBehavior}.`,
    `Intensity ${intensity.toFixed(2)}, lighting ${lighting.toFixed(2)}, atmosphere ${atmosphere.toFixed(2)}, environment ${environment.toFixed(2)}, material ${material.toFixed(2)}, motion ${motion.toFixed(2)}.`,
  ].join(" ");

  const target = state.approaching
    ? `Target at ${state.approaching.time.toFixed(2)}s: ${state.approaching.type} at intensity ${state.approaching.targetIntensity.toFixed(2)}. ${intensityWord(state)}.`
    : `Hold the current transformation. ${intensityWord(state)}. Same empty room, transformed look only.`;

  const body = [
    invariants,
    current,
    seedSentence(state),
    deltaSentence(state),
    NO_HUMANS_INLINE,
    target,
  ]
    .filter(Boolean)
    .join(" ");

  return clampPrompt(withNoHumans(body));
}

export function assertCompiledPrompt(prompt: string): string {
  if (prompt.length > X2_PROMPT_MAX_CHARS) {
    throw new Error("Compiled prompt exceeds X2's 1000-character limit");
  }
  return prompt;
}
