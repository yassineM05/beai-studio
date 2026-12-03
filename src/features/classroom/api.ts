"use client";

import { api, ApiError } from "@/features/admin/api";
import type { SegmentSpeech, VoiceInfo } from "@/lib/ai/speech";
import type { TutorSegment } from "@/lib/ai/tutor-response";
import { readNdjson } from "@/lib/ndjson";
import type { ConversationSummary, HistoryMessage, ReplayEvent, TranscribedQuestion } from "@/server/tutor/classroom";
import type { TutorStreamEvent } from "@/server/tutor/service";

// Browser-side calls of the student classroom.

export type Greeting = { segment: TutorSegment; speech: SegmentSpeech | null; voice: VoiceInfo | null; speechError?: string };

export const getGreeting = (teacherId: string, signal?: AbortSignal) =>
  api<Greeting>(`/api/teachers/${teacherId}/greeting`, { signal });

export const listConversations = (teacherId: string) =>
  api<{ conversations: ConversationSummary[] }>(`/api/teachers/${teacherId}/conversations`).then((r) => r.conversations);

export const getConversation = (id: string) =>
  api<{ id: string; teacherId: string; title: string | null; messages: HistoryMessage[] }>(`/api/conversations/${id}`);

export const deleteConversation = (id: string) => api<{ ok: true }>(`/api/conversations/${id}`, { method: "DELETE" });

export const transcribe = (teacherId: string, audio: Blob) =>
  api<TranscribedQuestion>(`/api/teachers/${teacherId}/transcribe`, {
    method: "POST",
    body: audio,
    headers: { "Content-Type": audio.type || "application/octet-stream" },
  });

async function stream<T>(path: string, init: RequestInit): Promise<AsyncGenerator<T>> {
  let response: Response;
  try {
    response = await fetch(path, init);
  } catch (error) {
    if (init.signal?.aborted) throw error;
    throw new ApiError(0, "network", "Connexion au serveur impossible. Vérifiez votre réseau.");
  }
  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as { error?: { code?: string; message?: string } } | null;
    throw new ApiError(response.status, body?.error?.code ?? "unknown", body?.error?.message ?? "Une erreur est survenue. Réessayez.");
  }
  return readNdjson<T>(response);
}

export const ask = (
  teacherId: string,
  body: { question: string; conversationId: string | null; speech: boolean },
  signal: AbortSignal,
) =>
  stream<TutorStreamEvent>(`/api/teachers/${teacherId}/ask`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal,
  });

export const replay = (messageId: string, signal: AbortSignal) =>
  stream<ReplayEvent>(`/api/messages/${messageId}/replay`, { signal });
