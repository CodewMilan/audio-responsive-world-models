/**
 * Seed catalog types and pure helpers.
 *
 * Kept free of `server-only` and `node:fs` so the sanitizer, the runtime,
 * and tests can all use them. The filesystem scan lives in
 * `seedCatalog.ts`, which is server-only.
 */

export type SeedCategory =
  | "surreal-landscape"
  | "party-psychedelic"
  | "collage-impressionist";

export interface SeedEntry {
  id: string;
  filename: string;
  category: SeedCategory;
  oneLiner: string;
  markdown: string;
}

export const SEED_MIME: Record<string, string> = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
};

export const IMAGE_EXTENSIONS = [".jpg", ".jpeg", ".png"];

/**
 * Seeds whose artwork depicts a person, crowd, face, or humanoid figure.
 * Verified by reading each description — keyword matching alone produces
 * false positives ("crowded sunflowers", "silhouetted trees").
 */
export const HUMAN_BEARING_SEED_IDS = new Set([
  "black-silhouettes-psychedelic-colorful-crowd",
  "cosmic-angel-spiral-galaxy-head",
  "person-silhouette-rainbow-cosmic-vortex",
  "person-silhouette-space-grid-wormhole",
  "psychedelic-couple-dancing-record-player",
  "surreal-rainbow-portal-wireframe-landscape",
  "ufo-yellow-beam-tree-landscape",
  "wireframe-heads-cosmic-perspective-grid",
  "wireframe-heads-rainbow-beam-space",
]);

/**
 * Safety net for seeds added later; the denylist above is the primary
 * guard. Deliberately conservative — words like "body" ("celestial
 * body"), "head" ("headland"), "crowd" ("crowded sunflowers"), and
 * "face" ("rock face") collide with landscape vocabulary and are
 * excluded so real seeds are not silently dropped.
 */
const HUMAN_NOUN = new RegExp(
  String.raw`\b(?:persons?|people|humans?|humanoid|man|men|woman|women|boy|girl|child|children|dancers?|portrait|human figure)\b`,
  "i",
);

/** Only the headline fields are scanned — full descriptions mention
 *  "silhouetted trees" and similar, which are not people. */
export function depictsHuman(id: string, markdown: string): boolean {
  if (HUMAN_BEARING_SEED_IDS.has(id)) return true;
  const subject = /\*\*Subject:\*\*\s*(.+)/i.exec(markdown)?.[1] ?? "";
  const oneLiner = /\*\*One-liner:\*\*\s*(.+)/i.exec(markdown)?.[1] ?? "";
  return HUMAN_NOUN.test(subject) || HUMAN_NOUN.test(oneLiner);
}

const PARTY_TERMS = [
  "disco",
  "party",
  "danc",
  "nightclub",
  "nightlife",
  "concert",
  "celebration",
  "rave",
  "festival",
];

const COLLAGE_TERMS = [
  "collage",
  "impressionis",
  "van gogh",
  "pixel art",
  "torn paper",
  "mixed media",
  "impasto",
];

const CATEGORIES: SeedCategory[] = [
  "surreal-landscape",
  "party-psychedelic",
  "collage-impressionist",
];

export function inferCategory(markdown: string): SeedCategory {
  const text = markdown.toLowerCase();
  const override = /\*\*category:\*\*\s*([a-z-]+)/.exec(text)?.[1];
  if (override && (CATEGORIES as string[]).includes(override)) {
    return override as SeedCategory;
  }
  if (PARTY_TERMS.some((t) => text.includes(t))) return "party-psychedelic";
  if (COLLAGE_TERMS.some((t) => text.includes(t))) return "collage-impressionist";
  return "surreal-landscape";
}

export function extractOneLiner(markdown: string): string {
  const m = /\*\*One-liner:\*\*\s*(.+)/.exec(markdown);
  if (m) return m[1]!.trim();
  for (const line of markdown.split(/\r?\n/)) {
    const t = line.trim();
    if (t && !t.startsWith("#")) return t;
  }
  return "";
}

/**
 * Resolve whatever seedId the LLM returned to a real catalog entry.
 * Exact id → normalized match → unique substring → previous seed
 * (continuity beats a random jump) → first catalog seed.
 */
export function resolveSeedId(
  requested: unknown,
  catalog: SeedEntry[],
  previousSeedId: string | null,
): string | null {
  if (catalog.length === 0) return null;
  const fallback = previousSeedId ?? catalog[0]!.id;
  if (typeof requested !== "string" || !requested.trim()) return fallback;

  const raw = requested.trim();
  if (catalog.some((s) => s.id === raw)) return raw;

  const normalize = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-");
  const wanted = normalize(raw);
  const normalized = catalog.find((s) => normalize(s.id) === wanted);
  if (normalized) return normalized.id;

  const containing = catalog.filter(
    (s) => normalize(s.id).includes(wanted) || wanted.includes(normalize(s.id)),
  );
  if (containing.length === 1) return containing[0]!.id;

  return fallback;
}

/**
 * Deterministic per-song shuffle so the LLM does not bias toward the
 * alphabetically-first seeds on every song.
 */
export function shuffleForSong(seeds: SeedEntry[], songId: string): SeedEntry[] {
  let h = 2166136261;
  for (let i = 0; i < songId.length; i++) {
    h ^= songId.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  let state = h >>> 0;
  const rand = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const out = [...seeds];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}
