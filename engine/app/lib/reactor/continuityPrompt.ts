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
    "This is a continuous live video stream. The source camera is the world reference.",
    "Do not change the room, architecture, layout, or spatial dimensions.",
    "Do not add, invent, or replace people or characters. Only restyle what is already visible.",
    "Preserve camera motion, identities, furniture, walls, floor scale, and composition.",
    "Transform the current live scene's lighting, color, and materials into a progressively more dreamlike neon look.",
    `The current transformation intensity is ${bounded.toFixed(2)}.`,
    "Same reality, transformed look only.",
  ].join(" ");

  const compiled = clampPrompt(prompt);
  if (compiled.length > X2_PROMPT_MAX_CHARS) {
    throw new Error("Phase 1 continuity prompt exceeds X2's 1000-character limit");
  }
  return compiled;
}
