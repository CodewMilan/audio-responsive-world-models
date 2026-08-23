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

export interface ScoreEvent {
  time: number;
  type: ScoreEventType;
  targetIntensity: number;
  environment?: number;
  lighting?: number;
  atmosphere?: number;
  materialTransformation?: number;
  motionEnergy?: number;
}

export interface TransformationScore {
  visualIdentity: VisualIdentity;
  persistentRules: string[];
  events: ScoreEvent[];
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
  "do not change the room, architecture, layout, or spatial dimensions",
  "do not add, invent, or replace people or characters",
  "preserve existing identities, furniture, walls, and floor scale",
  "transform lighting, color, and materials only — never replace the scene",
] as const;

export const SCORE_EVENT_TYPES = [
  "energy-jump",
  "energy-drop",
  "section-transition",
  "peak",
  "release",
] as const satisfies readonly ScoreEventType[];
