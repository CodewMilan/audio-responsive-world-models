export type SectionTrend = "building" | "steady" | "dropping";

export type SectionDominance =
  | "drum-heavy"
  | "bass-driven"
  | "vocal-led"
  | "sparse"
  | "balanced";

export type NotableKind =
  | "energy-jump"
  | "energy-drop"
  | "loudest"
  | "novelty-peak";

export type KeyMode = "major" | "minor" | "unknown";

export type BrightnessLabel = "dark" | "warm" | "bright" | "brilliant";

export type HarmonicPercussiveBalance =
  | "harmonic-dominant"
  | "balanced"
  | "percussion-driven";

export type SpectralMotion = "static" | "flowing" | "restless";

export type SpectralWidth = "narrow" | "full" | "wide";

export interface SectionDigest {
  start: number;
  end: number;
  label: string;
  energyMean: number;
  energyPeak: number;
  brightness: number;
  onsetRate: number;
  trend: SectionTrend;
  dominance: SectionDominance;
}

export interface NotableMoment {
  time: number;
  kind: NotableKind;
  strength: number;
}

/**
 * Runtime lookahead control plane. Matches the precomputed summaries
 * in docs.md. Extra NaadaKai fields are allowed but not required.
 */
export interface MusicalSummary {
  songId: string;
  durationSec: number;
  bpm: number | null;
  beatConfidence: number;
  keyEstimate: string;
  keyMode: KeyMode;
  harmonicCharacter: string;
  brightnessLabel: BrightnessLabel;
  harmonicPercussiveBalance: HarmonicPercussiveBalance;
  spectralMotion: SpectralMotion;
  spectralWidth: SpectralWidth;
  sections: SectionDigest[];
  notableMoments: NotableMoment[];
}

export interface SongListEntry {
  id: string;
  songId: string;
  durationSec: number;
  bpm: number | null;
  sectionCount: number;
  momentCount: number;
}

export class SummaryError extends Error {
  constructor(
    message: string,
    readonly status: number = 400,
  ) {
    super(message);
  }
}
