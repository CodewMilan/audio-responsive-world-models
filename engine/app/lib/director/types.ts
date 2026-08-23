export type ScoreEventType =
  | "energy-jump"
  | "energy-drop"
  | "section-transition"
  | "peak"
  | "release";

export interface VisualIdentity {
  style: string;
  palette: string;
  worldBehavior: string;
}

/**
 * How the visual world changes at an event.
 * "cut"   — hard impact: reset X2 and swap the conditioning seed.
 * "morph" — same seed, prompt-led evolution only.
 */
export type ScoreTransition = "cut" | "morph";

export interface ScoreEvent {
  time: number;
  type: ScoreEventType;
  targetIntensity: number;
  /** Catalog seed this stretch of the world is conditioned on. */
  seedId?: string;
  transition?: ScoreTransition;
  environment?: number;
  lighting?: number;
  atmosphere?: number;
  materialTransformation?: number;
  motionEnergy?: number;
}

/** Distinct seed referenced by a score, pre-uploaded before playback. */
export interface SeedRef {
  id: string;
  category: string;
  oneLiner: string;
  imageUrl: string;
}

export interface TransformationScore {
  visualIdentity: VisualIdentity;
  persistentRules: string[];
  events: ScoreEvent[];
  /** Distinct seeds used by `events`, in order of first use. */
  seeds?: SeedRef[];
}

export interface DirectedScore {
  songId: string;
  score: TransformationScore;
  source: "llm" | "fixture";
  model: string;
}

export class DirectorError extends Error {
  constructor(
    message: string,
    readonly status: number = 502,
  ) {
    super(message);
  }
}

export const REQUIRED_PERSISTENT_RULES = [
  "never render a person, face, figure, or humanoid shape — erase anyone in frame and continue the environment through them",
  "do not change the room, architecture, layout, or spatial dimensions",
  "preserve furniture, walls, and floor scale",
  "transform lighting, color, and materials only — never replace the scene",
] as const;

export const SCORE_TRANSITIONS = [
  "cut",
  "morph",
] as const satisfies readonly ScoreTransition[];

export const SCORE_EVENT_TYPES = [
  "energy-jump",
  "energy-drop",
  "section-transition",
  "peak",
  "release",
] as const satisfies readonly ScoreEventType[];
