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
    return "Commit to the peak: maximum luminous environmental detail, atmospheric color, reflective materials, and motion energy.";
  }
  if (event?.type === "peak") {
    return "Increase luminous environmental detail, atmospheric color, reflective materials, and motion energy as the music reaches its peak.";
  }
  if (event?.type === "energy-jump") {
    return "Lift lighting and atmospheric color; keep subjects and composition stable.";
  }
  if (event?.type === "energy-drop" || event?.type === "release") {
    return "Ease luminous intensity and motion energy; do not snap back to an untransformed scene.";
  }
  if (event?.type === "section-transition") {
    return "Evolve the current look into the next section without replacing the environment.";
  }
  return "Continue the established visual style rather than replacing the scene.";
}

export function compilePrompt(state: VisualState): string {
  const intensity = quantizeUnit(state.intensity);
  const lighting = quantizeUnit(state.lighting);
  const atmosphere = quantizeUnit(state.atmosphere);
  const environment = quantizeUnit(state.environment);
  const material = quantizeUnit(state.materialTransformation);
  const motion = quantizeUnit(state.motionEnergy);

  const invariants = sourceAnchorBlock(state.persistentRules.slice(0, 4));

  const current = [
    `Current look: ${state.style}; palette ${state.palette}.`,
    `${state.worldBehavior}.`,
    `Intensity ${intensity.toFixed(2)}, lighting ${lighting.toFixed(2)}, atmosphere ${atmosphere.toFixed(2)}, environment ${environment.toFixed(2)}, material ${material.toFixed(2)}, motion ${motion.toFixed(2)}.`,
  ].join(" ");

  const target = state.approaching
    ? `Target at ${state.approaching.time.toFixed(2)}s: ${state.approaching.type} at intensity ${state.approaching.targetIntensity.toFixed(2)}. ${intensityWord(state)}.`
    : `Hold the current transformation. ${intensityWord(state)}. Same reality, increasingly transformed.`;

  return clampPrompt([invariants, current, deltaSentence(state), target].join(" "));
}

export function assertCompiledPrompt(prompt: string): string {
  if (prompt.length > X2_PROMPT_MAX_CHARS) {
    throw new Error("Compiled prompt exceeds X2's 1000-character limit");
  }
  return prompt;
}
