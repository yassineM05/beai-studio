import type { Teacher } from "../../generated/prisma/client.ts";
import type { SegmentSpeech, VoiceInfo } from "../../lib/ai/speech.ts";
import type { TutorSegment } from "../../lib/ai/tutor-response.ts";
import { ai, providerInfo } from "../ai/registry.ts";
import { AiError } from "../ai/types.ts";
import { db } from "../db.ts";
import { activeConsent } from "../teachers/access.ts";

// The avatar's voice: which voice speaks for a teacher, and one answer segment
// → watermarked audio with word and viseme timings. Audio is never stored: a
// replay synthesizes the stored segments again.

export const WATERMARK_LABEL = "Voix synthétique générée par IA (BEAI)";

/**
 * The voice an avatar speaks with. A real teacher's cloned voice is used only
 * while the consent covers the voice and with the provider that cloned it;
 * otherwise a generic library voice stands in and the classroom says so.
 */
export async function resolveVoice(teacher: Teacher, signal?: AbortSignal): Promise<VoiceInfo> {
  const info = providerInfo("voice");
  const language = teacher.languages[0] ?? "fr";
  const profile = await db.voiceProfile.findFirst({
    where: { teacherId: teacher.id, status: "READY", providerVoiceId: { not: null } },
    orderBy: { createdAt: "desc" },
  });

  if (profile?.providerVoiceId && profile.provider === info.provider) {
    if (profile.kind === "LIBRARY") {
      const voices = await ai().voice.listVoices(language, { signal });
      const voice = voices.find((v) => v.id === profile.providerVoiceId);
      if (voice) {
        return { kind: "library", voiceId: voice.id, label: voice.label, provider: info.provider, simulated: info.simulated };
      }
    } else if (teacher.kind === "REAL") {
      const consent = await activeConsent(teacher.id);
      if (consent?.scopes.includes("VOICE")) {
        return {
          kind: "cloned",
          voiceId: profile.providerVoiceId,
          label: "Voix clonée du professeur",
          provider: info.provider,
          simulated: info.simulated,
        };
      }
    }
  }

  const voices = await ai().voice.listVoices(language, { signal });
  const voice = voices[0] ?? (await ai().voice.listVoices(undefined, { signal }))[0];
  if (!voice) throw new AiError("unsupported", "Aucune voix de synthèse disponible.");
  return { kind: "fallback", voiceId: voice.id, label: voice.label, provider: info.provider, simulated: info.simulated };
}

/** One segment → audio marked as AI-generated, with its timings. */
export async function speakSegment(
  teacher: Teacher,
  voice: VoiceInfo,
  segment: Pick<TutorSegment, "text" | "prosody">,
  signal?: AbortSignal,
): Promise<SegmentSpeech> {
  const language = teacher.languages[0] ?? "fr";
  const speech = await ai().voice.synthesize(
    { voiceId: voice.voiceId, text: segment.text, language, prosody: segment.prosody },
    { signal },
  );
  let audio = speech.audio;
  let watermarked = false;
  if (ai().watermark.info().mimeTypes.includes(audio.mimeType)) {
    const marked = await ai().watermark.mark(
      {
        audio,
        label: WATERMARK_LABEL,
        payload: { generator: "BEAI", teacher: teacher.id, voice: voice.kind, at: new Date().toISOString() },
      },
      { signal },
    );
    audio = marked.audio;
    watermarked = marked.applied;
  }
  return {
    audio: Buffer.from(audio.data).toString("base64"),
    mimeType: audio.mimeType,
    durationMs: audio.durationMs,
    words: speech.words,
    visemes: speech.visemes ?? [],
    timingSource: speech.timingSource,
    watermarked,
  };
}
