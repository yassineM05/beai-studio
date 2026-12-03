import type { PhonemeCue, TimingSource, VisemeCue, WordTiming } from "../../../lib/ai/visemes.ts";
import type { Prosody } from "../../../lib/ai/tutor-response.ts";
import type { AudioData, CallOptions, MediaFile, ProviderInfo } from "../types.ts";

// ── VoiceCloner ──────────────────────────────────────────────────────────────

/**
 * VoiceCloner — a clean voice sample (30 s minimum, 1–3 min recommended) →
 * a voice id usable by the VoiceProvider of the same provider.
 * deleteVoice is called when consent is withdrawn: it must remove the voice on
 * the provider side and be idempotent (unknown id = success).
 */
export type CloneVoiceRequest = {
  teacherId: string;
  displayName: string;
  language: string;
  sample: MediaFile;
  /** Id of the consent record authorizing the cloning, for the provider's own records. */
  consentId: string;
};

export type ClonedVoice = {
  voiceId: string;
  /** 0–1 estimate of how close the clone is, when the provider reports one. */
  quality?: number;
  warnings: string[];
};

export interface VoiceCloner {
  info(): ProviderInfo;
  clone(request: CloneVoiceRequest, options?: CallOptions): Promise<ClonedVoice>;
  deleteVoice(voiceId: string, options?: CallOptions): Promise<void>;
}

// ── VoiceProvider (text-to-speech) ───────────────────────────────────────────

/** A ready-made synthetic voice, chosen in a list for historical figures. */
export type LibraryVoice = {
  id: string;
  label: string;
  description: string;
  gender: "feminine" | "masculine" | "neutral";
  languages: string[];
};

export type SpeechRequest = {
  /** A library voice id or a cloned voice id from the VoiceCloner of the same provider. */
  voiceId: string;
  text: string;
  language: string;
  prosody: Prosody;
};

/**
 * Synthesized speech with its timings. Words, phonemes and visemes are in ms
 * from the start of `audio`, ordered and non-overlapping. A provider that can't
 * time visemes returns `visemes: null`: the registry then runs the configured
 * LipSyncAligner (Rhubarb-like fallback) and sets `timingSource` accordingly.
 */
export type SpeechResult = {
  audio: AudioData;
  words: WordTiming[];
  phonemes: PhonemeCue[];
  visemes: VisemeCue[] | null;
  timingSource: TimingSource;
};

export interface VoiceProvider {
  info(): ProviderInfo;
  listVoices(language?: string, options?: CallOptions): Promise<LibraryVoice[]>;
  synthesize(request: SpeechRequest, options?: CallOptions): Promise<SpeechResult>;
}

// ── LipSyncAligner (fallback for viseme timings) ─────────────────────────────

/**
 * LipSyncAligner — audio + its transcript → viseme timings. Used when the TTS
 * doesn't return visemes (Rhubarb Lip Sync, Montreal Forced Aligner, Gentle…).
 * RHUBARB_TO_VISEME maps Rhubarb mouth shapes to visemes.
 */
export type AlignRequest = {
  audio: AudioData;
  text: string;
  language: string;
};

export type Alignment = {
  words: WordTiming[];
  phonemes: PhonemeCue[];
  visemes: VisemeCue[];
  /** "aligned" when computed from the audio, "estimated" when only from the text. */
  timingSource: Exclude<TimingSource, "provider">;
};

export interface LipSyncAligner {
  info(): ProviderInfo;
  align(request: AlignRequest, options?: CallOptions): Promise<Alignment>;
}
