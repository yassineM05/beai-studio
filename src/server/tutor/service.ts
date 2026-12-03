import { z } from "zod";
import type { Prisma, Teacher } from "../../generated/prisma/client.ts";
import { DEFAULT_MANNER_PROFILE, type MannerProfile } from "../../lib/ai/manner-profile.ts";
import {
  TUTOR_RESPONSE_SCHEMA_VERSION,
  tutorSegmentJsonSchema,
  type Emotion,
  type TutorSegment,
} from "../../lib/ai/tutor-response.ts";
import { ai, providerInfo } from "../ai/registry.ts";
import { AiError, type ProviderInfo } from "../ai/types.ts";
import type { GuardVerdict } from "../ai/ports/index.ts";
import { audit } from "../audit.ts";
import { studentTeacherScope, type SessionUser } from "../auth/permissions.ts";
import { db } from "../db.ts";
import { conflict, notFound } from "../errors.ts";
import { searchCourse, type Excerpt } from "../knowledge/store.ts";
import { activeMannerProfile } from "../manners/service.ts";
import { activeConsent, loadManagedTeacher } from "../teachers/access.ts";
import { clampEmotion, clampSegment, newClampState, type Correction } from "./clamp.ts";
import { PROMPT_VERSION, renderSystemPrompt } from "./prompt.ts";
import { resolveVoice, speakSegment } from "./speech.ts";
import type { SegmentSpeech, VoiceInfo } from "../../lib/ai/speech.ts";

// A student's question → the teacher avatar's answer, streamed segment by
// segment: guard on the question, course retrieval, versioned prompt, the
// configured TutorLLM, then for each segment the MannerProfile clamp and the
// guard on the answer. Students' exchanges are stored; admin previews are not.

export const MAX_SEGMENTS = 8;
export const questionSchema = z.string().trim().min(1, "Posez une question.").max(1000, "Question trop longue (1000 caractères au plus).");

export type TutorStreamEvent =
  | {
      type: "start";
      conversationId: string | null;
      promptVersion: string;
      provider: { tutor: string; simulated: boolean };
      excerpts: { docId: string; title: string; score: number }[];
      manner: { version: number | null; draft: boolean };
      /** The voice that speaks the answer; null when speech is off or unavailable. */
      voice: VoiceInfo | null;
    }
  | { type: "guard"; stage: "question" | "answer"; verdict: GuardVerdict["verdict"]; categories: string[] }
  | {
      type: "segment";
      index: number;
      segment: TutorSegment;
      corrections: Correction[];
      /** Audio and timings; null when speech is off or synthesis failed (`speechError`). */
      speech: SegmentSpeech | null;
      speechError?: string;
    }
  | {
      type: "done";
      check_understanding: string | null;
      global_emotion: Emotion;
      corrections: number;
      conversationId: string | null;
      messageId: string | null;
    }
  | { type: "error"; code: string; message: string };

type Prepared = {
  actor: SessionUser;
  teacher: Teacher;
  question: string;
  manner: MannerProfile;
  mannerVersion: number | null;
  draftManner: boolean;
  persist: boolean;
  /** Synthesize each segment (classroom); off for text-only callers. */
  speech: boolean;
  conversationId: string | null;
  history: { role: "student" | "teacher"; text: string }[];
};

async function assertConsent(teacher: Teacher) {
  if (teacher.kind === "REAL" && !(await activeConsent(teacher.id))) {
    throw conflict("consent_required", "Cet avatar n'est plus disponible.");
  }
}

/** Student side: a published teacher the student may see. Throws before streaming. */
export async function prepareStudentQuestion(
  actor: SessionUser,
  teacherId: string,
  input: { question: unknown; conversationId?: string | null; speech?: boolean | null },
): Promise<Prepared> {
  const question = questionSchema.parse(input.question);
  const teacher = await db.teacher.findFirst({ where: { id: teacherId, ...studentTeacherScope(actor) } });
  if (!teacher) throw notFound("Professeur introuvable.");
  await assertConsent(teacher);
  const manner = await activeMannerProfile(teacher.id);
  if (!manner) throw conflict("not_ready", "Cet avatar n'est pas encore prêt.");

  let conversationId: string | null = null;
  if (input.conversationId) {
    const found = await db.conversation.findFirst({
      where: { id: input.conversationId, studentId: actor.id, teacherId: teacher.id },
      select: { id: true },
    });
    if (!found) throw notFound("Conversation introuvable.");
    conversationId = found.id;
  }
  const history = conversationId
    ? (
        await db.message.findMany({
          where: { conversationId },
          orderBy: { createdAt: "desc" },
          take: 6,
          select: { role: true, text: true },
        })
      )
        .reverse()
        .map((m) => ({ role: m.role === "STUDENT" ? ("student" as const) : ("teacher" as const), text: m.text }))
    : [];

  return {
    actor,
    teacher,
    question,
    manner: manner.data,
    mannerVersion: manner.version,
    draftManner: false,
    persist: true,
    speech: input.speech !== false,
    conversationId,
    history,
  };
}

/** Admin side: try the avatar with a profile being edited. Nothing is stored. */
export async function preparePreview(
  actor: SessionUser,
  teacherId: string,
  input: { question: unknown; manner?: MannerProfile | null },
): Promise<Prepared> {
  const question = questionSchema.parse(input.question);
  const teacher = await loadManagedTeacher(actor, teacherId);
  if (teacher.status === "CONSENT_WITHDRAWN") throw conflict("consent_withdrawn", "Le consentement a été retiré.");
  await assertConsent(teacher);
  const active = input.manner ? null : await activeMannerProfile(teacher.id);
  return {
    actor,
    teacher,
    question,
    manner: input.manner ?? active?.data ?? DEFAULT_MANNER_PROFILE,
    mannerVersion: active?.version ?? null,
    draftManner: Boolean(input.manner),
    persist: false,
    speech: false,
    conversationId: null,
    history: [],
  };
}

/** A segment saying the guard's safe reply, calm and without gesture. */
function safeSegment(text: string): TutorSegment {
  return {
    text,
    prosody: { rate: 0.95, pitch: 0, volume: 1, emphasis_words: [] },
    pause_after_ms: 400,
    emotion: "concerned",
    face: { expression: "concerned", eyebrows: "inner_up", blink_rate_modifier: 1 },
    gaze: "student",
    head: "still",
    gesture: null,
    board_action: null,
    catchphrase_used: null,
    modern_note: null,
    citations: [],
  };
}

function guardRequest(p: Prepared, stage: "question" | "answer", text: string) {
  return {
    stage,
    text,
    language: p.teacher.languages[0] ?? "fr",
    teacher: { kind: p.teacher.kind, displayName: p.teacher.displayName, subjects: p.teacher.subjects },
    address: p.manner.verbal.address,
  } as const;
}

async function auditGuard(p: Prepared, stage: "question" | "answer", verdict: GuardVerdict) {
  // The student's words are not copied into the audit log: categories only.
  await audit({
    actor: p.actor,
    action: "tutor.guarded",
    targetType: "teacher",
    targetId: p.teacher.id,
    schoolId: p.teacher.schoolId,
    metadata: { teacherId: p.teacher.id, stage, verdict: verdict.verdict, categories: verdict.categories, preview: !p.persist },
  }).catch((error: unknown) => console.error("[tutor] audit impossible", error));
}

async function save(
  p: Prepared,
  answer: {
    segments: TutorSegment[];
    check_understanding: string | null;
    global_emotion: Emotion;
    corrections: Correction[];
    excerpts: Excerpt[];
    tutor: ProviderInfo | null;
    guard: { stage: string; verdict: string; categories: string[] } | null;
  },
): Promise<{ conversationId: string; messageId: string }> {
  return db.$transaction(async (tx) => {
    const conversationId =
      p.conversationId ??
      (
        await tx.conversation.create({
          data: { studentId: p.actor.id, teacherId: p.teacher.id, title: p.question.slice(0, 80) },
        })
      ).id;
    await tx.message.create({ data: { conversationId, role: "STUDENT", text: p.question } });
    const payload = {
      schema_version: TUTOR_RESPONSE_SCHEMA_VERSION,
      segments: answer.segments,
      check_understanding: answer.check_understanding,
      global_emotion: answer.global_emotion,
      corrections: answer.corrections,
      promptVersion: PROMPT_VERSION,
      mannerVersion: p.mannerVersion,
      provider: answer.tutor ? { name: answer.tutor.provider, version: answer.tutor.version } : null,
      excerpts: answer.excerpts.map((e) => ({ docId: e.docId, score: e.score })),
      guard: answer.guard,
    };
    const message = await tx.message.create({
      data: {
        conversationId,
        role: "TEACHER",
        text: answer.segments.map((s) => s.text).join(" "),
        payload: payload as unknown as Prisma.InputJsonValue,
      },
    });
    await tx.conversation.update({ where: { id: conversationId }, data: { updatedAt: new Date() } });
    return { conversationId, messageId: message.id };
  });
}

function aiMessage(error: unknown): { code: string; message: string } {
  if (error instanceof AiError) return { code: error.code, message: error.message };
  console.error("[tutor]", error);
  return { code: "internal", message: "L'avatar n'a pas pu répondre. Réessayez dans un instant." };
}

export async function* streamAnswer(p: Prepared, signal?: AbortSignal): AsyncGenerator<TutorStreamEvent> {
  const tutorInfo = (() => {
    try {
      return providerInfo("tutor");
    } catch {
      return null;
    }
  })();
  let voice: VoiceInfo | null = null;
  const start = (excerpts: Excerpt[]): TutorStreamEvent => ({
    type: "start",
    conversationId: p.conversationId,
    promptVersion: PROMPT_VERSION,
    provider: { tutor: tutorInfo ? `${tutorInfo.provider} ${tutorInfo.version}` : "?", simulated: tutorInfo?.simulated ?? true },
    excerpts: excerpts.map((e) => ({ docId: e.docId, title: e.title, score: Math.round(e.score * 100) / 100 })),
    manner: { version: p.mannerVersion, draft: p.draftManner },
    voice,
  });
  // Speech is best effort: if synthesis fails the text answer still goes on, silently.
  let speechFailed = false;
  const segmentEvent = async (index: number, segment: TutorSegment, corrections: Correction[]): Promise<TutorStreamEvent> => {
    if (!voice || speechFailed) return { type: "segment", index, segment, corrections, speech: null };
    try {
      return { type: "segment", index, segment, corrections, speech: await speakSegment(p.teacher, voice, segment, signal) };
    } catch (error) {
      if (signal?.aborted) throw error;
      speechFailed = true;
      console.error("[tutor] synthèse vocale impossible", error);
      return { type: "segment", index, segment, corrections, speech: null, speechError: aiMessage(error).message };
    }
  };

  try {
    if (p.speech) {
      try {
        voice = await resolveVoice(p.teacher, signal);
      } catch (error) {
        if (signal?.aborted) throw error;
        console.error("[tutor] voix indisponible", error);
      }
    }
    // 1. The question stays in the teaching frame.
    const verdict = await ai().guard.check(guardRequest(p, "question", p.question), { signal });
    if (verdict.verdict !== "allow") {
      await auditGuard(p, "question", verdict);
      const segment = safeSegment(verdict.safeReply ?? "Parlons plutôt du cours.");
      yield start([]);
      yield { type: "guard", stage: "question", verdict: verdict.verdict, categories: verdict.categories };
      yield await segmentEvent(0, segment, []);
      const saved = p.persist
        ? await save(p, {
            segments: [segment],
            check_understanding: null,
            global_emotion: "concerned",
            corrections: [],
            excerpts: [],
            tutor: null,
            guard: { stage: "question", verdict: verdict.verdict, categories: verdict.categories },
          })
        : null;
      yield {
        type: "done",
        check_understanding: null,
        global_emotion: "concerned",
        corrections: 0,
        conversationId: saved?.conversationId ?? p.conversationId,
        messageId: saved?.messageId ?? null,
      };
      return;
    }

    // 2. Course passages, 3. versioned prompt.
    const excerpts = await searchCourse(p.teacher.id, p.question, { signal });
    yield start(excerpts);
    const system = renderSystemPrompt({
      teacher: p.teacher,
      level: p.teacher.levels[0] ?? null,
      language: p.teacher.languages[0] ?? "fr",
      manner: p.manner,
      excerpts,
      maxSegments: MAX_SEGMENTS,
    });

    // 4. Stream, clamp and check each segment as it arrives.
    const state = newClampState();
    const segments: TutorSegment[] = [];
    const corrections: Correction[] = [];
    let guard: { stage: string; verdict: string; categories: string[] } | null = null;
    let done: { check_understanding: string | null; global_emotion: Emotion } | null = null;

    for await (const event of ai().tutor.respond(
      {
        promptVersion: PROMPT_VERSION,
        system,
        history: p.history,
        question: p.question,
        context: {
          teacher: {
            kind: p.teacher.kind,
            displayName: p.teacher.displayName,
            honorific: p.teacher.honorific,
            era: p.teacher.era,
            birthYear: p.teacher.birthYear,
            deathYear: p.teacher.deathYear,
            subjects: p.teacher.subjects,
            level: p.teacher.levels[0] ?? null,
            language: p.teacher.languages[0] ?? "fr",
          },
          manner: p.manner,
          excerpts: excerpts.map((e) => ({ docId: e.docId, title: e.title, text: e.text, score: e.score })),
        },
        responseSchema: tutorSegmentJsonSchema(),
        maxSegments: MAX_SEGMENTS,
      },
      { signal },
    )) {
      if (event.type === "segment") {
        const clamped = clampSegment(event.segment, segments.length, p.manner, state, { teacherKind: p.teacher.kind });
        // The modern note is shown to the student too: it goes through the guard with the text.
        const said = [clamped.segment.text, clamped.segment.modern_note].filter(Boolean).join(" ");
        const check = await ai().guard.check(guardRequest(p, "answer", said), { signal });
        if (check.verdict !== "allow") {
          // Nothing more is said in the teacher's name: the safe reply ends the answer.
          await auditGuard(p, "answer", check);
          guard = { stage: "answer", verdict: check.verdict, categories: check.categories };
          yield { type: "guard", stage: "answer", verdict: check.verdict, categories: check.categories };
          const segment = safeSegment(check.safeReply ?? "Revenons au cours.");
          segments.push(segment);
          yield await segmentEvent(segments.length - 1, segment, []);
          done = { check_understanding: null, global_emotion: "concerned" };
          break;
        }
        segments.push(clamped.segment);
        corrections.push(...clamped.corrections);
        yield await segmentEvent(segments.length - 1, clamped.segment, clamped.corrections);
      } else {
        const emotion = clampEmotion(event.global_emotion, p.manner);
        if (emotion !== event.global_emotion) {
          corrections.push({ segment: -1, field: "global_emotion", from: event.global_emotion, to: emotion, rule: "émotion plus marquée que le tempérament du professeur" });
        }
        done = { check_understanding: event.check_understanding, global_emotion: emotion };
      }
    }
    if (!done || !segments.length) throw new AiError("contract_violation", "Réponse incomplète du modèle.");

    const saved = p.persist
      ? await save(p, { segments, ...done, corrections, excerpts, tutor: tutorInfo, guard })
      : null;
    yield {
      type: "done",
      ...done,
      corrections: corrections.length,
      conversationId: saved?.conversationId ?? p.conversationId,
      messageId: saved?.messageId ?? null,
    };
  } catch (error) {
    if (signal?.aborted) return;
    yield { type: "error", ...aiMessage(error) };
  }
}
