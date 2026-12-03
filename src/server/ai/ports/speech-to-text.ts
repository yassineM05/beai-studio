import type { WordTiming } from "../../../lib/ai/visemes.ts";
import type { AudioData, CallOptions, ProviderInfo } from "../types.ts";

/**
 * SpeechToText — a student's spoken question → text with per-word timings.
 * The audio is deleted after transcription; adapters must not keep it.
 * Contract: words are in reading order, inside the audio, and each word
 * appears in `text` in that order (punctuation may differ).
 */
export type TranscribeRequest = {
  audio: AudioData;
  /** Expected language (BCP 47, e.g. "fr"); the adapter may detect another. */
  language: string;
  /** Domain words that help recognition (subject vocabulary, teacher's name). */
  hints?: string[];
};

export type Transcript = {
  text: string;
  language: string;
  words: WordTiming[];
  durationMs: number;
};

export interface SpeechToText {
  info(): ProviderInfo;
  transcribe(request: TranscribeRequest, options?: CallOptions): Promise<Transcript>;
}
