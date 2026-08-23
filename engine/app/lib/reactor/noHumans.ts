import { clampWithMandatoryTail } from "./x2Policy";

/**
 * Absolute no-human enforcement.
 *
 * The live camera will frequently contain people. X2 must render the
 * transformed world with none of them: not restyled, not stylized, not
 * silhouetted. Where a person stands, the environment closes over them.
 *
 * This clause is appended to EVERY prompt that reaches the wire — the
 * scheduled score prompts, the manual prompt box, and the Phase 1
 * continuity prompt. It is applied last and the body is clamped around
 * it, so a long prompt can never truncate the rule away.
 *
 * Kept deliberately short: it costs ~200 of the 1000-character budget.
 */
export const NO_HUMANS_SUFFIX =
  "ZERO HUMANS: never render a person, face, head, hand, limb, body, silhouette, statue, or humanoid figure. If people appear in the source, erase them and continue the floor, wall, and lighting through them. Empty environment only.";

/** Short restatement placed inside the body, so the rule is stated twice. */
export const NO_HUMANS_INLINE = "Keep the space empty of people.";

export function withNoHumans(body: string): string {
  if (body.includes("ZERO HUMANS")) return body.trim();
  return clampWithMandatoryTail(body, NO_HUMANS_SUFFIX);
}
