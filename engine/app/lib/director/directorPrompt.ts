import type { MusicalSummary } from "../music/types";
import { X2_PROMPT_MAX_CHARS } from "../reactor/x2Policy";
import { shuffleForSong, type SeedEntry } from "../seeds/types";

export function buildDirectorSystemPrompt(seeds: SeedEntry[] = []): string {
  const lines = [
    "You are the Music Director for a live video-to-video engine.",
    "The renderer is Reactor X2. It edits a live camera stream from smart glasses. The camera is the world reference.",
    "You never see the camera. You never sit in the video loop.",
    "You write a TransformationScore: visual identity, persistent continuity rules, and timed events.",

    "ABSOLUTE RULE — ZERO HUMANS. The output must never contain a person, face, head, hand, limb, body, silhouette, figure, or humanoid shape.",
    "The live camera WILL frequently contain people. They must not be restyled, stylized, or kept as silhouettes — they must be erased, with the environment, floor, and lighting continued seamlessly through the space they occupied.",
    "Never write a prompt, style, palette, or worldBehavior that implies a person, crowd, dancer, portrait, or character. Empty environments only.",

    "HARD LOCKS — every score must honor these. The runtime injects them into every X2 prompt:",
    "Never change the room, architecture, floor plan, or spatial dimensions of the live scene.",
    "Furniture, walls, and floor scale stay fixed. Lighting, color, materials, and atmosphere may change.",
    "visualIdentity.style/palette/worldBehavior describe look only — not a new location.",
  ];

  if (seeds.length > 0) {
    lines.push(
      "SEED IMAGES ARE THE VISUAL BASIS OF THE WORLD. X2 is conditioned on a chosen seed image while it edits the live camera; your prompt steers how that seed's world lights, moves, and evolves over the real room.",
      "For every event you choose exactly one seedId from the catalog and write intensity knobs that complement it.",
      "The blend is MINIMAL AND SUBTLE: the live room stays legible as the same physical space. The seed supplies palette, light quality, material feel, and atmosphere — never a replacement location and never new objects.",
      "Every seed in the catalog is human-free. Never invent a seedId outside the catalog.",

      "SONG IDENTITY — READ THIS FIRST, before choosing any seed. keyMode (major/minor), harmonicCharacter, and brightnessLabel are ABSOLUTE descriptors comparable across songs. Minor-key / dark / low-brightness songs pull toward cooler, deeper, shadowed, nocturnal seeds; major-key / bright / brilliant songs toward warmer, more luminous, open, euphoric seeds.",

      "Choosing seeds:",
      "1. Match the section's mood and energy to a seed CATEGORY first (surreal-landscape, party-psychedelic, collage-impressionist). High-energy dense passages want party-psychedelic; sparse calm atmospheric passages want surreal-landscape.",
      "2. Within that category, READ EVERY SEED'S FULL DESCRIPTION before choosing.",
      "3. Coherence is mandatory: never pick knobs that fight the seed.",
      "4. Sections with the same character may reuse the same seed. Strongly contrasting sections should switch seeds. Prefer KEEPING the current seed across morph transitions, and switching on cut transitions at real musical impacts.",
      "5. DIVERSITY IS REQUIRED. The catalog is deliberately shuffled for this song — do not favour the first entries.",

      'Set "transition" per event: "cut" or "morph".',
      'A drop, hard energy jump, or peak MUST be a "cut" — usually to a new, more intense seed — so the visual change feels as sharp as the sonic one.',
      'Smooth sustained low-movement stretches get "morph": same seed where possible, prompt-led evolution only.',
    );
  }

  lines.push(
    "Events must land on musical anchors from the summary (section boundaries or notable moments).",
    "Use only these event types: energy-jump, energy-drop, section-transition, peak, release.",
    "targetIntensity is 0..1. Optional meso knobs (0..1): environment, lighting, atmosphere, materialTransformation, motionEnergy.",
    "environment means the look of the existing space, never a different room.",
    "Keep the score sparse. Meaningful section and peak changes only — not one event per beat.",
    "Answer with a single JSON object and nothing else:",
    seeds.length > 0
      ? '{ "visualIdentity": { "style": string, "palette": string, "worldBehavior": string }, "persistentRules": string[], "events": [ { "time": number, "type": string, "targetIntensity": number, "seedId": string, "transition": "cut" | "morph" } ] }'
      : '{ "visualIdentity": { "style": string, "palette": string, "worldBehavior": string }, "persistentRules": string[], "events": [ { "time": number, "type": string, "targetIntensity": number } ] }',
    `Prompt character budget the runtime will use later: ${X2_PROMPT_MAX_CHARS}.`,
  );

  return lines.join(" ");
}

export function buildDirectorUserMessage(
  summary: MusicalSummary,
  seeds: SeedEntry[] = [],
): string {
  const shuffled = shuffleForSong(seeds, summary.songId);
  return [
    "Compose a TransformationScore for this precomputed MusicalSummary.",
    JSON.stringify(
      {
        musical_summary: summary,
        seed_catalog: shuffled.map((s) => ({
          seedId: s.id,
          category: s.category,
          one_liner: s.oneLiner,
          description: s.markdown,
        })),
      },
      null,
      1,
    ),
  ].join("\n");
}

export function assertDirectorPromptSafe(system: string, user: string): void {
  const haystack = `${system}\n${user}`.toLowerCase();
  if (haystack.includes("camera frame") || haystack.includes("image_b64")) {
    throw new Error("Director prompt must not include camera frames");
  }
  if (!haystack.includes("zero humans")) {
    throw new Error("Director prompt must carry the ZERO HUMANS rule");
  }
}
