/**
 * Prompt-level source anchoring.
 *
 * X2's `set_reference_image` is a character/style swap and restarts the
 * stream (`generation_stopped` reason `reference_image_changed`). That
 * fights a live music-sync take. The camera is the world reference;
 * every compiled prompt restates these invariants instead.
 */

export const SOURCE_ANCHOR_INVARIANTS = [
  "This is a continuous live video stream. The source camera is the world reference.",
  "Do not change the room, architecture, layout, or spatial dimensions of the source scene.",
  "Do not add, invent, duplicate, or replace people or characters. Only restyle who and what is already visible.",
  "Preserve camera motion, identities, furniture, walls, floor scale, and composition.",
  "Same reality, transformed look only — never a new location or a new cast.",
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
