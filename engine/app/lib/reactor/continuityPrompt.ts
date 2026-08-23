import { withNoHumans } from "./noHumans";
import { X2_PROMPT_MAX_CHARS } from "./x2Policy";

/**
 * Phase 1 static prompt — four conceptual layers in one paragraph.
 * Used before a score is loaded; the compiler replaces it during playback.
 *
 * Layers:
 *   1. invariants  — what must never change
 *   2. current     — live camera is the scene
 *   3. delta       — the transformation being applied
 *   4. target      — trajectory, not a reset
 *
 * The no-human rule is appended last and the body clamped around it.
 */
export function buildPhase1ContinuityPrompt(intensity = 0.35): string {
  const bounded = Math.min(1, Math.max(0, intensity));
  const body = [
    "Live camera stream is the world reference.",
    "Keep the room's geometry, layout, furniture, walls, and floor scale exactly as shown.",
    "Transform the current live scene's lighting, color, and materials into a progressively more dreamlike neon look.",
    `The current transformation intensity is ${bounded.toFixed(2)}.`,
    "Same empty reality, transformed look only.",
  ].join(" ");

  const compiled = withNoHumans(body);
  if (compiled.length > X2_PROMPT_MAX_CHARS) {
    throw new Error("Phase 1 continuity prompt exceeds X2's 1000-character limit");
  }
  return compiled;
}
