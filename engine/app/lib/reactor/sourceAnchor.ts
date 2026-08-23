/**
 * Prompt-level source anchoring.
 *
 * The live camera is the world reference. A seed image may additionally
 * condition the render (see `setReferenceImage` in LiveStage), but the
 * seed only supplies palette, light, and material feel — the geometry of
 * the real room always wins. Every compiled prompt restates that, plus
 * the absolute no-human rule.
 */

export const SOURCE_ANCHOR_INVARIANTS = [
  "Live camera stream is the world reference.",
  "Keep the room's geometry, layout, furniture, walls, and floor scale exactly as shown.",
  "A reference image supplies palette, light, and material feel only — never a new location or new objects.",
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
