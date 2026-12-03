import { readFile, rm } from "node:fs/promises";
import { fileTypeFromFile } from "file-type";
import type { Teacher } from "../../generated/prisma/client.ts";
import type { MannerProfile } from "../../lib/ai/manner-profile.ts";
import { SPEECH_LIMITS, type SegmentSpeech, type VoiceInfo } from "../../lib/ai/speech.ts";
import { tutorSegmentSchema, type TutorSegment } from "../../lib/ai/tutor-response.ts";
import { ai, providerInfo } from "../ai/registry.ts";
import { AiError } from "../ai/types.ts";
import { studentTeacherScope, type SessionUser } from "../auth/permissions.ts";
import { db } from "../db.ts";
import { AppError, conflict, notFound } from "../errors.ts";
import { activeMannerProfile } from "../manners/service.ts";
import { activeConsent } from "../teachers/access.ts";
import { probeMedia } from "../uploads/probe.ts";
import { receiveToTemp } from "../uploads/receive.ts";
import { UploadError } from "../uploads/errors.ts";
import { clampSegment, newClampState } from "./clamp.ts";
import { resolveVoice, speakSegment } from "./speech.ts";

// The student's classroom: what the page needs to show the avatar, the
// greeting said at the start of each session, replays, spoken questions and
// the conversation history with one teacher.

export type ClassroomTeacher = {
  id: string;
  kind: "REAL" | "HISTORICAL";
  name: string;
  displayName: string;
  subjects: string[];
  levels: string[];
  language: string;
  era: string | null;
  birthYear: number | null;
  deathYear: number | null;
  bio: string | null;
};

export type ClassroomView = {
  teacher: ClassroomTeacher;
  /** Encrypted GLB of the avatar, read through a signed link; null: the placeholder mannequin is built in the browser. */
  avatarFileId: string | null;
  manner: MannerProfile;
  simulated: { tutor: boolean; voice: boolean; stt: boolean };
};

export type ConversationSummary = { id: string; title: string | null; updatedAt: string; messages: number };

export type HistoryMessage =
  | { id: string; role: "student"; text: string; createdAt: string }
  | {
      id: string;
      role: "teacher";
      text: string;
      createdAt: string;
      segments: TutorSegment[];
      check_understanding: string | null;
      guarded: boolean;
    };

const fullName = (t: Pick<Teacher, "honorific" | "displayName">) =>
  `${t.honorific ? `${t.honorific} ` : ""}${t.displayName}`;

function simulated(port: "tutor" | "voice" | "stt"): boolean {
  try {
    return providerInfo(port).simulated;
  } catch {
    return true;
  }
}

/** A published teacher the student may see, still consented. */
export async function loadClassroomTeacher(actor: SessionUser, teacherId: string): Promise<Teacher> {
  const teacher = await db.teacher.findFirst({ where: { id: teacherId, ...studentTeacherScope(actor) } });
  if (!teacher) throw notFound("Professeur introuvable.");
  if (teacher.kind === "REAL" && !(await activeConsent(teacher.id))) {
    throw conflict("consent_required", "Cet avatar n'est plus disponible.");
  }
  return teacher;
}

export async function classroomView(actor: SessionUser, teacherId: string): Promise<ClassroomView> {
  const teacher = await loadClassroomTeacher(actor, teacherId);
  const manner = await activeMannerProfile(teacher.id);
  if (!manner) throw conflict("not_ready", "Cet avatar n'est pas encore prêt.");
  const avatar = await db.avatarAsset.findFirst({
    where: { teacherId: teacher.id, status: "READY", fileId: { not: null } },
    orderBy: { createdAt: "desc" },
    select: { fileId: true },
  });
  return {
    teacher: {
      id: teacher.id,
      kind: teacher.kind,
      name: fullName(teacher),
      displayName: teacher.displayName,
      subjects: teacher.subjects,
      levels: teacher.levels,
      language: teacher.languages[0] ?? "fr",
      era: teacher.era,
      birthYear: teacher.birthYear,
      deathYear: teacher.deathYear,
      bio: teacher.bio,
    },
    avatarFileId: avatar?.fileId ?? null,
    manner: manner.data,
    simulated: { tutor: simulated("tutor"), voice: simulated("voice"), stt: simulated("stt") },
  };
}

// ── Greeting ─────────────────────────────────────────────────────────────────

/**
 * Said at the start of each session: the avatar introduces itself as an AI.
 * The text is built here, never taken from the client, so nobody can make a
 * teacher's cloned voice say arbitrary words.
 */
export function greetingText(teacher: Teacher, manner: MannerProfile): string {
  const tu = manner.verbal.address === "tu";
  const ask = tu ? "Pose-moi ta question !" : "Posez-moi votre question !";
  if (teacher.kind === "HISTORICAL") {
    return `Bonjour ! Je suis ${fullName(teacher)}, ou plutôt un personnage reconstitué par une intelligence artificielle d'après ce que l'on sait de ${teacher.displayName}. Je peux me tromper, et certaines idées de mon époque ont été dépassées depuis. ${ask}`;
  }
  return `Bonjour ! Je suis l'avatar IA de ${fullName(teacher)}, créé avec son accord. Mes réponses sont générées par une intelligence artificielle à partir de son cours : elles peuvent contenir des erreurs. ${ask}`;
}

export function greetingSegment(teacher: Teacher, manner: MannerProfile): TutorSegment {
  const segment = tutorSegmentSchema.parse({
    text: greetingText(teacher, manner),
    prosody: { rate: 1, pitch: 0, volume: 1, emphasis_words: [] },
    pause_after_ms: 300,
    emotion: "joyful",
    face: { expression: "smile", eyebrows: "raised", blink_rate_modifier: 1 },
    gaze: "student",
    head: "nod",
    gesture: { type: "iconic", description: "salut de la main", hand: "dominant", amplitude: 0.6, start_word: "Bonjour" },
    board_action: null,
    catchphrase_used: null,
    modern_note: null,
    citations: [],
  });
  // The teacher's manners apply to the greeting too (no smile if they rarely smile…).
  return clampSegment(segment, 0, manner, newClampState()).segment;
}

export async function greeting(
  actor: SessionUser,
  teacherId: string,
  signal?: AbortSignal,
): Promise<{ segment: TutorSegment; speech: SegmentSpeech | null; voice: VoiceInfo | null; speechError?: string }> {
  const teacher = await loadClassroomTeacher(actor, teacherId);
  const manner = await activeMannerProfile(teacher.id);
  if (!manner) throw conflict("not_ready", "Cet avatar n'est pas encore prêt.");
  const segment = greetingSegment(teacher, manner.data);
  try {
    const voice = await resolveVoice(teacher, signal);
    return { segment, voice, speech: await speakSegment(teacher, voice, segment, signal) };
  } catch (error) {
    if (signal?.aborted) throw error;
    console.error("[classroom] annonce non synthétisée", error);
    return { segment, voice: null, speech: null, speechError: speechErrorMessage(error) };
  }
}

function speechErrorMessage(error: unknown): string {
  return error instanceof AiError ? error.message : "La voix de l'avatar est indisponible pour le moment.";
}

// ── History and replay ───────────────────────────────────────────────────────

export async function listConversations(actor: SessionUser, teacherId: string): Promise<ConversationSummary[]> {
  const teacher = await loadClassroomTeacher(actor, teacherId);
  const rows = await db.conversation.findMany({
    where: { studentId: actor.id, teacherId: teacher.id },
    orderBy: { updatedAt: "desc" },
    take: 50,
    select: { id: true, title: true, updatedAt: true, _count: { select: { messages: true } } },
  });
  return rows.map((c) => ({ id: c.id, title: c.title, updatedAt: c.updatedAt.toISOString(), messages: c._count.messages }));
}

type StoredPayload = {
  segments?: unknown;
  check_understanding?: string | null;
  guard?: unknown;
};

function storedSegments(payload: unknown): TutorSegment[] {
  const raw = (payload as StoredPayload | null)?.segments;
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((s) => {
    const parsed = tutorSegmentSchema.safeParse(s);
    return parsed.success ? [parsed.data] : [];
  });
}

/** The student's own conversation; the teacher must still be visible to them. */
async function ownConversation(actor: SessionUser, conversationId: string) {
  const conversation = await db.conversation.findFirst({
    where: { id: conversationId, studentId: actor.id },
    select: { id: true, teacherId: true, title: true },
  });
  if (!conversation) throw notFound("Conversation introuvable.");
  const teacher = await loadClassroomTeacher(actor, conversation.teacherId);
  return { conversation, teacher };
}

export async function conversationMessages(
  actor: SessionUser,
  conversationId: string,
): Promise<{ id: string; teacherId: string; title: string | null; messages: HistoryMessage[] }> {
  const { conversation } = await ownConversation(actor, conversationId);
  const rows = await db.message.findMany({
    where: { conversationId: conversation.id },
    orderBy: { createdAt: "asc" },
    select: { id: true, role: true, text: true, payload: true, createdAt: true },
  });
  return {
    id: conversation.id,
    teacherId: conversation.teacherId,
    title: conversation.title,
    messages: rows.map((m): HistoryMessage =>
      m.role === "STUDENT"
        ? { id: m.id, role: "student", text: m.text, createdAt: m.createdAt.toISOString() }
        : {
            id: m.id,
            role: "teacher",
            text: m.text,
            createdAt: m.createdAt.toISOString(),
            segments: storedSegments(m.payload),
            check_understanding: (m.payload as StoredPayload | null)?.check_understanding ?? null,
            guarded: Boolean((m.payload as StoredPayload | null)?.guard),
          },
    ),
  };
}

/** The student deletes one of their conversations (questions and answers). */
export async function deleteConversation(actor: SessionUser, conversationId: string): Promise<void> {
  const found = await db.conversation.findFirst({ where: { id: conversationId, studentId: actor.id }, select: { id: true } });
  if (!found) throw notFound("Conversation introuvable.");
  await db.conversation.delete({ where: { id: found.id } });
}

export type ReplayEvent =
  | { type: "start"; messageId: string; voice: VoiceInfo | null; segments: number }
  | { type: "segment"; index: number; segment: TutorSegment; speech: SegmentSpeech | null; speechError?: string }
  | { type: "done" }
  | { type: "error"; code: string; message: string };

/**
 * Replays a stored answer: the same segments, spoken again (audio is never
 * kept). Only the student who asked, while the avatar is still available.
 */
export async function loadReplay(actor: SessionUser, messageId: string) {
  const message = await db.message.findFirst({
    where: { id: messageId, role: "TEACHER", conversation: { studentId: actor.id } },
    select: { id: true, payload: true, conversation: { select: { teacherId: true } } },
  });
  if (!message) throw notFound("Réponse introuvable.");
  const teacher = await loadClassroomTeacher(actor, message.conversation.teacherId);
  const segments = storedSegments(message.payload);
  if (!segments.length) throw conflict("empty", "Cette réponse ne peut pas être réécoutée.");
  return { messageId: message.id, teacher, segments };
}

export async function* streamReplay(
  replay: Awaited<ReturnType<typeof loadReplay>>,
  signal?: AbortSignal,
): AsyncGenerator<ReplayEvent> {
  let voice: VoiceInfo | null = null;
  let speechError: string | undefined;
  try {
    voice = await resolveVoice(replay.teacher, signal);
  } catch (error) {
    if (signal?.aborted) return;
    speechError = speechErrorMessage(error);
  }
  yield { type: "start", messageId: replay.messageId, voice, segments: replay.segments.length };
  for (const [index, segment] of replay.segments.entries()) {
    if (signal?.aborted) return;
    let speech: SegmentSpeech | null = null;
    if (voice && !speechError) {
      try {
        speech = await speakSegment(replay.teacher, voice, segment, signal);
      } catch (error) {
        if (signal?.aborted) return;
        speechError = speechErrorMessage(error);
        yield { type: "segment", index, segment, speech: null, speechError };
        continue;
      }
    }
    yield { type: "segment", index, segment, speech };
  }
  yield { type: "done" };
}

// ── Spoken question ──────────────────────────────────────────────────────────

/** What browsers record (MediaRecorder) or upload. Detected from the bytes, not the header. */
const QUESTION_AUDIO = new Set([
  "audio/webm",
  "video/webm",
  "audio/ogg",
  "audio/opus",
  "audio/wav",
  "audio/x-wav",
  "audio/vnd.wave",
  "audio/mp4",
  "audio/x-m4a",
  "video/mp4",
  "audio/mpeg",
]);

export type TranscribedQuestion = {
  text: string;
  language: string;
  durationMs: number;
  /** Mean word confidence (0–1), null when the recognizer gives none. */
  confidence: number | null;
  simulated: boolean;
};

/**
 * A spoken question → text the student checks before sending. The audio only
 * lives in a private temp file during the call and is deleted right after.
 */
export async function transcribeQuestion(
  actor: SessionUser,
  teacherId: string,
  body: ReadableStream<Uint8Array> | null,
  signal?: AbortSignal,
): Promise<TranscribedQuestion> {
  const teacher = await loadClassroomTeacher(actor, teacherId);
  const received = await receiveToTemp(body, SPEECH_LIMITS.maxQuestionBytes);
  try {
    const type = await fileTypeFromFile(received.path);
    if (!type || !QUESTION_AUDIO.has(type.mime)) {
      throw new UploadError("unsupported_format", "Enregistrement audio non reconnu.");
    }
    let durationMs: number | null;
    try {
      const probe = await probeMedia(received.path);
      if (!probe.hasAudio) throw new UploadError("unreadable", "L'enregistrement ne contient pas de son.");
      durationMs = probe.durationMs;
    } catch (error) {
      if (error instanceof UploadError) throw error;
      throw new UploadError("unreadable", "L'enregistrement est illisible.");
    }
    if (!durationMs) throw new UploadError("unreadable", "Durée de l'enregistrement illisible.");
    if (durationMs > SPEECH_LIMITS.maxQuestionMs + 500) {
      throw new UploadError("too_long", "Question trop longue : 60 secondes au plus.");
    }
    const audio = { data: new Uint8Array(await readFile(received.path)), mimeType: type.mime, durationMs };
    let transcript;
    try {
      transcript = await ai().stt.transcribe(
        { audio, language: teacher.languages[0] ?? "fr", hints: [teacher.displayName, ...teacher.subjects] },
        { signal },
      );
    } catch (error) {
      if (error instanceof AiError) throw new AppError(503, "stt_failed", error.message);
      throw error;
    }
    const confidences = transcript.words.flatMap((w) => (w.confidence === undefined ? [] : [w.confidence]));
    return {
      text: transcript.text.trim(),
      language: transcript.language,
      durationMs: Math.round(durationMs),
      confidence: confidences.length
        ? Math.round((confidences.reduce((a, b) => a + b, 0) / confidences.length) * 100) / 100
        : null,
      simulated: simulated("stt"),
    };
  } finally {
    await rm(received.path, { force: true });
  }
}
