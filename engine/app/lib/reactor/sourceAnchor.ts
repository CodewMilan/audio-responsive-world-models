/**
 * Prompt-level source anchoring.
 *
 * X2's `set_reference_image` is a character/style swap and restarts the
 * stream (`generation_stopped` reason `reference_image_changed`). That
 * fights a live music-sync take. The camera is the world reference;
 * every compiled prompt restates these invariants instead.
 */

export const SOURCE_ANCHOR_INVARIANTS = [
  "This is a continuous live video stream.",
  "Preserve the current camera viewpoint and motion, major subjects, broad composition, and spatial relationships.",
  "Maintain continuity with the previous generated state.",
  "Do not abruptly replace the environment or invent a new scene.",
  "The source camera is the world reference.",
] as const;

export function sourceAnchorBlock(extraRules: readonly string[] = []): string {
  const seen = new Set<string>();
  const parts: string[] = [];
  for (const rule of [...SOURCE_ANCHOR_INVARIANTS, ...extraRules]) {
    const key = rule.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    parts.push(rule);
  }
  return parts.join(" ");
}
