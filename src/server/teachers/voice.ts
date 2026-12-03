import { z } from "zod";
import type { Teacher } from "../../generated/prisma/client.ts";
import type { SegmentSpeech } from "../../lib/ai/speech.ts";
import { ai, providerInfo } from "../ai/registry.ts";
import { AiError } from "../ai/types.ts";
import { audit, type RequestMeta } from "../audit.ts";
import type { SessionUser } from "../auth/permissions.ts";
import { db } from "../db.ts";
import { AppError, badRequest, conflict } from "../errors.ts";
import { speakSegment } from "../tutor/speech.ts";
import { loadManagedTeacher, lockTeacher } from "./access.ts";

// A historical figure has no voice of its own: the admin picks a synthetic
// voice in the library of the configured VoiceProvider. The choice is a
// VoiceProfile of kind LIBRARY (nothing to delete at the provider). Real
// teachers keep their cloned voice.

export type LibraryVoiceOption = {
  id: string;
  label: string;
  description: string;
  gender: "feminine" | "masculine" | "neutral";
};

export type VoiceChoiceView = {
  language: string;
  provider: { name: string; simulated: boolean };
  voices: LibraryVoiceOption[];
  /** The chosen voice; `available` is false when it no longer exists with the configured provider. */
  selected: { voiceId: string; label: string | null; provider: string; available: boolean; chosenAt: string } | null;
  /** The library could not be read (provider down…). */
  error: string | null;
};

export const chooseVoiceSchema = z.object({ voiceId: z.string().trim().min(1).max(200) });

const PREVIEW_PROSODY = { rate: 1, pitch: 0, volume: 1, emphasis_words: [] };

function language(teacher: Teacher): string {
  return teacher.languages[0] ?? "fr";
}

async function historicalTeacher(actor: SessionUser, teacherId: string): Promise<Teacher> {
  const teacher = await loadManagedTeacher(actor, teacherId);
  if (teacher.kind !== "HISTORICAL") {
    throw conflict("not_applicable", "La voix d'un professeur réel est clonée à partir de son échantillon.");
  }
  return teacher;
}

async function library(teacher: Teacher, signal?: AbortSignal): Promise<LibraryVoiceOption[]> {
  const voices = await ai().voice.listVoices(language(teacher), { signal });
  return voices.map((v) => ({ id: v.id, label: v.label, description: v.description, gender: v.gender }));
}

function unavailable(error: unknown): AppError {
  if (error instanceof AiError) return new AppError(503, "voice_unavailable", "La bibliothèque de voix est indisponible pour le moment.");
  return error as AppError;
}

export async function voiceChoiceView(actor: SessionUser, teacherId: string, signal?: AbortSignal): Promise<VoiceChoiceView> {
  const teacher = await historicalTeacher(actor, teacherId);
  const info = providerInfo("voice");
  let voices: LibraryVoiceOption[] = [];
  let error: string | null = null;
  try {
    voices = await library(teacher, signal);
  } catch (e) {
    if (signal?.aborted) throw e;
    error = unavailable(e).message;
  }
  const profile = await db.voiceProfile.findFirst({
    where: { teacherId: teacher.id, kind: "LIBRARY", status: "READY", providerVoiceId: { not: null } },
    orderBy: { createdAt: "desc" },
  });
  const match = profile && profile.provider === info.provider ? voices.find((v) => v.id === profile.providerVoiceId) : undefined;
  return {
    language: language(teacher),
    provider: { name: info.provider, simulated: info.simulated },
    voices,
    selected: profile?.providerVoiceId
      ? {
          voiceId: profile.providerVoiceId,
          label: match?.label ?? null,
          provider: profile.provider,
          available: Boolean(match),
          chosenAt: profile.createdAt.toISOString(),
        }
      : null,
    error,
  };
}

/** Records the admin's choice; replaces the previous library voice. */
export async function chooseLibraryVoice(
  actor: SessionUser,
  teacherId: string,
  input: unknown,
  request?: RequestMeta,
): Promise<VoiceChoiceView> {
  const { voiceId } = chooseVoiceSchema.parse(input);
  const teacher = await historicalTeacher(actor, teacherId);
  let voices: LibraryVoiceOption[];
  try {
    voices = await library(teacher);
  } catch (e) {
    throw unavailable(e);
  }
  const voice = voices.find((v) => v.id === voiceId);
  if (!voice) throw badRequest("unknown_voice", "Cette voix n'existe pas dans la bibliothèque pour cette langue.");
  const info = providerInfo("voice");

  await db.$transaction(async (tx) => {
    await lockTeacher(tx, teacher.id);
    await tx.voiceProfile.deleteMany({ where: { teacherId: teacher.id, kind: "LIBRARY" } });
    await tx.voiceProfile.create({
      data: {
        teacherId: teacher.id,
        kind: "LIBRARY",
        status: "READY",
        provider: info.provider,
        providerVersion: info.version,
        providerVoiceId: voice.id,
      },
    });
    await audit(
      {
        actor,
        action: "voice.selected",
        targetType: "teacher",
        targetId: teacher.id,
        schoolId: teacher.schoolId,
        metadata: { teacherId: teacher.id, voiceId: voice.id, label: voice.label, provider: info.provider },
        request,
      },
      tx,
    );
  });
  return voiceChoiceView(actor, teacherId);
}

/** A short sentence in a library voice, watermarked like the classroom audio. */
export async function previewLibraryVoice(
  actor: SessionUser,
  teacherId: string,
  input: unknown,
  signal?: AbortSignal,
): Promise<SegmentSpeech & { text: string }> {
  const { voiceId } = chooseVoiceSchema.parse(input);
  const teacher = await historicalTeacher(actor, teacherId);
  try {
    const voices = await library(teacher, signal);
    const voice = voices.find((v) => v.id === voiceId);
    if (!voice) throw badRequest("unknown_voice", "Cette voix n'existe pas dans la bibliothèque pour cette langue.");
    const info = providerInfo("voice");
    const text = `Bonjour, je suis ${teacher.displayName}. C'est avec cette voix que je répondrai aux élèves.`;
    const speech = await speakSegment(
      teacher,
      { kind: "library", voiceId: voice.id, label: voice.label, provider: info.provider, simulated: info.simulated },
      { text, prosody: PREVIEW_PROSODY },
      signal,
    );
    return { ...speech, text };
  } catch (e) {
    if (signal?.aborted) throw e;
    throw unavailable(e);
  }
}
