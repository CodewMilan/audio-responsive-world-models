import { X2_PROMPT_MAX_CHARS, clampPrompt } from "./x2Policy";

/**
 * Phase 1 static prompt — four conceptual layers in one paragraph.
 * Later phases replace this with the compiler (VisualState → prompt).
 *
 * Layers:
 *   1. invariants  — what must never change
 *   2. current     — live camera is the scene
 *   3. delta       — the transformation being applied
 *   4. target      — trajectory, not a reset
 */
export function buildPhase1ContinuityPrompt(intensity = 0.35): string {
  const bounded = Math.min(1, Math.max(0, intensity));
  const prompt = [
    "This is a continuous live video stream.",
    "Preserve the current camera viewpoint and motion, major subjects, broad composition, and spatial relationships.",
    "Maintain continuity with the previous generated state.",
    "Do not abruptly replace the environment or invent a new scene.",
    "The source camera is the world reference.",
    "Transform the current live scene into a progressively more dreamlike neon reality: luminous environmental detail, atmospheric color, reflective materials, and subtle motion energy.",
    `The current transformation intensity is ${bounded.toFixed(2)}.`,
    "Same reality, increasingly transformed.",
  ].join(" ");

  const compiled = clampPrompt(prompt);
  if (compiled.length > X2_PROMPT_MAX_CHARS) {
    throw new Error("Phase 1 continuity prompt exceeds X2's 1000-character limit");
  }
  return compiled;
}
