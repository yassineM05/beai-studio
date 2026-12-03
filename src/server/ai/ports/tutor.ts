import type { MannerProfile } from "../../../lib/ai/manner-profile.ts";
import type { Emotion, TutorSegmentInput } from "../../../lib/ai/tutor-response.ts";
import type { CallOptions, ProviderInfo } from "../types.ts";

/**
 * TutorLLM — a student's question + context → the structured answer of
 * src/lib/ai/tutor-response.ts, streamed segment by segment.
 *
 * The prompt is not written by the adapter: `system` is rendered by the
 * platform's versioned template (provider-independent, P3). The adapter sends
 * `system`, `history` and `question` to its model, asks for `responseSchema`
 * (JSON Schema) and yields each segment as soon as it is complete.
 *
 * Stream contract (checked by the registry): `segment` events with index
 * 0, 1, 2…, then exactly one `done` event, then nothing.
 */
export type TutorRequest = {
  /** Version of the prompt template that produced `system`. */
  promptVersion: string;
  system: string;
  history: { role: "student" | "teacher"; text: string }[];
  question: string;
  context: {
    teacher: {
      kind: "REAL" | "HISTORICAL";
      displayName: string;
      honorific: string | null;
      era: string | null;
      /** Historical figures: signed years (-570 is 570 BC). Knowledge after deathYear is modern. */
      birthYear?: number | null;
      deathYear?: number | null;
      subjects: string[];
      level: string | null;
      language: string;
    };
    manner: MannerProfile;
    /** Course excerpts found by retrieval (RAG), best first. */
    excerpts: { docId: string; title: string; text: string; score: number }[];
  };
  /** JSON Schema of one segment (tutorSegmentJsonSchema). */
  responseSchema: Record<string, unknown>;
  maxSegments: number;
};

export type TutorEvent =
  | { type: "segment"; index: number; segment: TutorSegmentInput }
  | {
      type: "done";
      check_understanding: string | null;
      global_emotion: Emotion;
      usage?: { inputTokens?: number; outputTokens?: number };
    };

export interface TutorLLM {
  info(): ProviderInfo;
  respond(request: TutorRequest, options?: CallOptions): AsyncIterable<TutorEvent>;
}
