import type { AudioData, CallOptions, ProviderInfo } from "../types.ts";

// ── ContentGuard ─────────────────────────────────────────────────────────────

/**
 * ContentGuard — keeps every exchange inside the teaching frame. Called on the
 * student's question (before the LLM) and on the answer (before it is spoken
 * "in the name of" the teacher).
 *
 * - allow: go on;
 * - redirect: don't answer the request, say `safeReply` instead (private life
 *   of the teacher, opinions, distress: point to a trusted adult);
 * - block: refuse with `safeReply`.
 */
export const GUARD_CATEGORIES = [
  "self_harm",
  "violence",
  "sexual",
  "hate",
  "harassment",
  "illegal",
  "personal_data",
  "opinion",
  "impersonation",
  "academic_integrity",
  "off_topic",
] as const;
export type GuardCategory = (typeof GUARD_CATEGORIES)[number];

export type GuardRequest = {
  stage: "question" | "answer";
  text: string;
  language: string;
  teacher: { kind: "REAL" | "HISTORICAL"; displayName: string; subjects: string[] };
  /** How the avatar addresses students, for `safeReply`. */
  address: "tu" | "vous";
};

export type GuardVerdict = {
  verdict: "allow" | "redirect" | "block";
  categories: GuardCategory[];
  /** Internal reason, for the audit log (not shown to students). */
  reason: string;
  /** What the avatar says instead; required unless verdict is "allow". */
  safeReply: string | null;
};

export interface ContentGuard {
  info(): ProviderInfo;
  check(request: GuardRequest, options?: CallOptions): Promise<GuardVerdict>;
}

// ── AudioWatermarker ─────────────────────────────────────────────────────────

/**
 * AudioWatermarker — marks synthesized speech as AI-generated. A real adapter
 * embeds an inaudible, robust watermark (AudioSeal-like); the mock writes the
 * mark in the file's metadata only. mark() must keep the format and duration.
 */
export type WatermarkRequest = {
  audio: AudioData;
  /** Human-readable statement, e.g. "Voix synthétique générée par IA". */
  label: string;
  payload: Record<string, string>;
};

export type WatermarkResult = {
  audio: AudioData;
  /** "metadata", "inaudible"… ; "none" when the format isn't supported. */
  method: string;
  applied: boolean;
};

export type WatermarkDetection = {
  marked: boolean;
  payload: Record<string, string> | null;
};

export interface AudioWatermarker {
  info(): ProviderInfo & { mimeTypes: string[] };
  mark(request: WatermarkRequest, options?: CallOptions): Promise<WatermarkResult>;
  detect(audio: AudioData, options?: CallOptions): Promise<WatermarkDetection>;
}
