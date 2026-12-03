import type { MannerProfile } from "../../../lib/ai/manner-profile.ts";
import type { CallOptions, MediaFile, ProviderInfo } from "../types.ts";

/**
 * MannerExtractor — how a person speaks, looks and moves → MannerProfile
 * (schema in src/lib/ai/manner-profile.ts, validated by the registry).
 *
 * - extractFromMedia: a real teacher's teaching video (3–10 min) and/or voice
 *   sample. Typical building blocks: face/pose landmarks (MediaPipe-like),
 *   prosody analysis (Parselmouth-like), a transcript for verbal habits.
 * - generateFromDescription: a historical figure, from biographical sources
 *   (typically an LLM).
 *
 * The profile is a draft: an admin reviews and corrects it before publication.
 */
export type ExtractMannersRequest = {
  displayName: string;
  language: string;
  video?: MediaFile;
  voice?: MediaFile;
};

export type DescribeMannersRequest = {
  displayName: string;
  language: string;
  era?: string | null;
  /** Biographical sources and the admin's notes. */
  biography: string;
};

export type MannerSection = "audio" | "face" | "body" | "verbal" | "emotion";

export type MannerExtraction = {
  profile: MannerProfile;
  /** 0–1 per section: how much of it comes from evidence rather than defaults. */
  confidence: Record<MannerSection, number>;
  warnings: string[];
};

export interface MannerExtractor {
  info(): ProviderInfo;
  extractFromMedia(
    request: ExtractMannersRequest,
    options?: CallOptions,
  ): Promise<MannerExtraction>;
  generateFromDescription(
    request: DescribeMannersRequest,
    options?: CallOptions,
  ): Promise<MannerExtraction>;
}
