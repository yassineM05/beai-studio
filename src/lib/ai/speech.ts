import type { TimingSource, VisemeCue, WordTiming } from "./visemes.ts";

// Shared by the server (speech in the answer stream) and the classroom page.

/** Synthesized audio of one answer segment, with the timings that drive the avatar. */
export type SegmentSpeech = {
  /** Base64 of the audio file (watermarked when the watermarker supports the format). */
  audio: string;
  mimeType: string;
  durationMs: number;
  words: WordTiming[];
  visemes: VisemeCue[];
  timingSource: TimingSource;
  /** true when an "AI-generated" watermark was embedded in the audio. */
  watermarked: boolean;
};

/**
 * Which voice speaks: the teacher's cloned voice, a library voice chosen for
 * the avatar, or a generic library voice standing in (`fallback`) because no
 * usable voice exists (no consent for the voice, voice cloned with another
 * provider, historical figure without a chosen voice yet).
 */
export type VoiceInfo = {
  kind: "cloned" | "library" | "fallback";
  voiceId: string;
  label: string;
  provider: string;
  /** Demonstration voice: a hum following the text, not real speech. */
  simulated: boolean;
};

export const SPEECH_LIMITS = {
  /** A spoken question: at most 60 s and 10 MB. */
  maxQuestionMs: 60_000,
  maxQuestionBytes: 10 * 1024 * 1024,
} as const;
