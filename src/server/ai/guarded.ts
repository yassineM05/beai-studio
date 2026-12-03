import { z } from "zod";
import { mannerProfileSchema } from "../../lib/ai/manner-profile.ts";
import {
  TUTOR_RESPONSE_SCHEMA_VERSION,
  tutorResponseSchema,
  tutorSegmentSchema,
  EMOTIONS,
  type TutorSegment,
} from "../../lib/ai/tutor-response.ts";
import {
  TIMING_SOURCES,
  phonemeCueSchema,
  timelineProblems,
  visemeCueSchema,
  wordTimingSchema,
  type VisemeCue,
} from "../../lib/ai/visemes.ts";
import { GlbError, avatarContractProblems, inspectGlb } from "./formats/glb.ts";
import { GUARD_CATEGORIES, type PortMap } from "./ports/index.ts";
import type {
  AvatarResult,
  Embeddings,
  LipSyncAligner,
  SpeechResult,
  TutorEvent,
  TutorRequest,
} from "./ports/index.ts";
import { AiError, type CallOptions, type PortName, type ProviderInfo } from "./types.ts";

// The registry never hands out a raw adapter: every call goes through these
// wrappers, which
// - cut the call at the port's time limit, even if the adapter ignores `signal`;
// - turn any failure into an AiError tagged with the port and provider;
// - check every result against the port's contract (contract_violation);
// - add what the platform guarantees on top of the adapter (viseme fallback,
//   embedding batches, morph targets read from the GLB).
// Callers can therefore trust what they receive, whatever adapter runs.

export type Ctx = { port: PortName; provider: string; timeoutMs: number };

// ── Errors and time limits ───────────────────────────────────────────────────

type CutReason = "timeout" | "aborted" | null;

function toAiError(error: unknown, ctx: Ctx, cut: CutReason): AiError {
  const tag = { port: ctx.port, provider: ctx.provider, cause: error };
  // The call was cut (time limit or caller's signal): that is the reason, whatever the adapter threw.
  if (cut === "timeout")
    return new AiError("timeout", "Le service IA a mis trop de temps à répondre.", tag);
  if (cut === "aborted") return new AiError("aborted", "Traitement annulé.", tag);
  if (error instanceof AiError) {
    if (error.port && error.provider) return error;
    return new AiError(error.code, error.message, { ...tag, retryable: error.retryable });
  }
  if (error instanceof Error && error.name === "TimeoutError") {
    return new AiError("timeout", "Le service IA a mis trop de temps à répondre.", tag);
  }
  if (error instanceof Error && error.name === "AbortError")
    return new AiError("aborted", "Traitement annulé.", tag);
  if (error instanceof GlbError)
    return new AiError("contract_violation", `Avatar invalide : ${error.message}`, tag);
  // Network errors, 5xx, crashes inside the adapter: worth a retry.
  return new AiError("unavailable", "Le service IA est indisponible pour le moment.", tag);
}

/** The caller's signal combined with the port's time limit. */
function limit(ctx: Ctx, options?: CallOptions) {
  const timeout = AbortSignal.timeout(ctx.timeoutMs);
  const signal = options?.signal ? AbortSignal.any([options.signal, timeout]) : timeout;
  const aborted = new Promise<never>((_, reject) => {
    const fail = () => reject(signal.reason);
    if (signal.aborted) fail();
    else signal.addEventListener("abort", fail, { once: true });
  });
  aborted.catch(() => {}); // only observed through race()
  const cut = (): CutReason =>
    !signal.aborted ? null : options?.signal?.aborted ? "aborted" : "timeout";
  return { signal, aborted, cut };
}

/** Lets an adapter promise lose a race without an unhandled rejection. */
function settled<T>(promise: Promise<T>): Promise<T> {
  promise.catch(() => {});
  return promise;
}

async function run<T>(
  ctx: Ctx,
  options: CallOptions | undefined,
  fn: (o: CallOptions) => Promise<T>,
): Promise<T> {
  const { signal, aborted, cut } = limit(ctx, options);
  try {
    if (signal.aborted) throw signal.reason;
    // Even an adapter that ignores `signal` is cut off at the limit.
    return await Promise.race([settled(fn({ signal })), aborted]);
  } catch (error) {
    throw toAiError(error, ctx, cut());
  }
}

// ── Contract checks ──────────────────────────────────────────────────────────

function violation(ctx: Ctx, what: string, details: string[]): AiError {
  const shown = details.slice(0, 5).join(" ; ");
  return new AiError(
    "contract_violation",
    `${what} non conforme au contrat : ${shown}${details.length > 5 ? "…" : ""}`,
    {
      port: ctx.port,
      provider: ctx.provider,
    },
  );
}

function invalidInput(ctx: Ctx, message: string): AiError {
  return new AiError("invalid_input", message, { port: ctx.port, provider: ctx.provider });
}

function issues(error: z.ZodError): string[] {
  return error.issues.map((i) => `${i.path.join(".") || "(racine)"} : ${i.message}`);
}

function check<S extends z.ZodType>(
  ctx: Ctx,
  what: string,
  schema: S,
  value: unknown,
): z.output<S> {
  const parsed = schema.safeParse(value);
  if (!parsed.success) throw violation(ctx, what, issues(parsed.error));
  return parsed.data;
}

const bytes = z.instanceof(Uint8Array).refine((b) => b.byteLength > 0, "vide");
const audioSchema = z.object({
  data: bytes,
  mimeType: z.string().regex(/^audio\/[\w.+-]+$/, "type MIME audio attendu"),
  durationMs: z.number().finite().positive(),
});
const warnings = z.array(z.string());

const providerInfoSchema = z.object({
  provider: z.string().min(1),
  version: z.string().min(1),
  model: z.string().min(1).optional(),
  simulated: z.boolean(),
  capabilities: z.array(z.string()),
});

/** Checks info() once, when the registry creates the adapter. */
export function checkInfo(ctx: Ctx, info: unknown, expected: { simulated: boolean }): ProviderInfo {
  const parsed = check(ctx, "info()", providerInfoSchema.loose(), info);
  if (parsed.provider !== ctx.provider) {
    throw violation(ctx, "info()", [
      `provider vaut "${parsed.provider}" au lieu de "${ctx.provider}"`,
    ]);
  }
  if (parsed.simulated !== expected.simulated) {
    throw violation(ctx, "info()", ["simulated ne correspond pas au catalogue"]);
  }
  if (ctx.port === "embeddings") {
    check(
      ctx,
      "info()",
      z.object({
        dimensions: z.number().int().positive(),
        maxBatchSize: z.number().int().positive(),
      }),
      info,
    );
  }
  if (ctx.port === "watermark")
    check(ctx, "info()", z.object({ mimeTypes: z.array(z.string()).min(1) }), info);
  return parsed;
}

function timeline(
  ctx: Ctx,
  what: string,
  cues: { start: number; end: number }[],
  durationMs: number,
) {
  const problems = timelineProblems(cues, durationMs);
  if (problems.length) throw violation(ctx, what, problems);
}

/** Lower case, no accents, letters and digits only: to compare a transcript with its words. */
function plain(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

function wordsInText(words: { word: string }[], text: string): string[] {
  const haystack = ` ${plain(text)} `;
  let cursor = 0;
  const problems: string[] = [];
  for (const [i, w] of words.entries()) {
    const needle = plain(w.word);
    if (!needle) continue;
    const at = haystack.indexOf(needle, cursor);
    if (at < 0) problems.push(`mot #${i} « ${w.word} » absent du texte ou hors ordre`);
    else cursor = at + needle.length;
  }
  return problems;
}

// ── Avatar ───────────────────────────────────────────────────────────────────

export type GuardedAvatar = PortMap["avatar"];

function guardAvatar(adapter: PortMap["avatar"], ctx: Ctx): GuardedAvatar {
  return {
    info: () => adapter.info(),
    generate: (request, options) =>
      run(ctx, options, async (o) => {
        const result = check(
          ctx,
          "Avatar",
          z.object({
            glb: bytes,
            morphTargets: z.array(z.string()),
            heightM: z.number().positive().max(3).optional(),
            warnings,
          }),
          await adapter.generate(request, o),
        );
        const summary = inspectGlb(result.glb);
        const problems = avatarContractProblems(summary);
        if (problems.length) throw violation(ctx, "Avatar", problems);
        // The file is the reference: the list comes from it, not from the adapter.
        return { ...result, morphTargets: summary.morphTargets } satisfies AvatarResult;
      }),
  };
}

// ── Voice cloning ────────────────────────────────────────────────────────────

function guardVoiceCloner(adapter: PortMap["voiceCloner"], ctx: Ctx): PortMap["voiceCloner"] {
  return {
    info: () => adapter.info(),
    clone: (request, options) =>
      run(ctx, options, async (o) =>
        check(
          ctx,
          "Voix clonée",
          z.object({
            voiceId: z.string().min(1).max(200),
            quality: z.number().min(0).max(1).optional(),
            warnings,
          }),
          await adapter.clone(request, o),
        ),
      ),
    deleteVoice: (voiceId, options) => {
      if (!voiceId) return Promise.reject(invalidInput(ctx, "Identifiant de voix manquant."));
      return run(ctx, options, (o) => adapter.deleteVoice(voiceId, o));
    },
  };
}

// ── Speech synthesis, with the lip-sync fallback ─────────────────────────────

/** A synthesized speech whose visemes are always present (provider, aligner or estimate). */
export type GuardedSpeechResult = SpeechResult & { visemes: VisemeCue[] };
export type GuardedVoiceProvider = Omit<PortMap["voice"], "synthesize"> & {
  synthesize(
    request: Parameters<PortMap["voice"]["synthesize"]>[0],
    options?: CallOptions,
  ): Promise<GuardedSpeechResult>;
};

const libraryVoiceSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  description: z.string(),
  gender: z.enum(["feminine", "masculine", "neutral"]),
  languages: z.array(z.string().min(2)).min(1),
});

const speechSchema = z.object({
  audio: audioSchema,
  words: z.array(wordTimingSchema),
  phonemes: z.array(phonemeCueSchema),
  visemes: z.array(visemeCueSchema).nullable(),
  timingSource: z.enum(TIMING_SOURCES),
});

function guardVoice(
  adapter: PortMap["voice"],
  ctx: Ctx,
  lipSync: () => LipSyncAligner,
): GuardedVoiceProvider {
  return {
    info: () => adapter.info(),
    listVoices: (language, options) =>
      run(ctx, options, async (o) =>
        check(
          ctx,
          "Liste des voix",
          z.array(libraryVoiceSchema),
          await adapter.listVoices(language, o),
        ),
      ),
    synthesize: async (request, options) => {
      if (!request.text.trim()) throw invalidInput(ctx, "Texte vide à prononcer.");
      if (!request.voiceId) throw invalidInput(ctx, "Aucune voix choisie.");
      const speech = await run(ctx, options, async (o) =>
        check(ctx, "Synthèse vocale", speechSchema, await adapter.synthesize(request, o)),
      );
      const duration = speech.audio.durationMs;
      timeline(ctx, "Timings des mots", speech.words, duration);
      timeline(ctx, "Timings des phonèmes", speech.phonemes, duration);
      if (speech.visemes) {
        timeline(ctx, "Timings des visèmes", speech.visemes, duration);
        return { ...speech, visemes: speech.visemes };
      }
      // No visemes from the TTS: the configured aligner computes them from the audio.
      const alignment = await lipSync().align(
        { audio: speech.audio, text: request.text, language: request.language },
        options,
      );
      return {
        ...speech,
        words: speech.words.length ? speech.words : alignment.words,
        phonemes: speech.phonemes.length ? speech.phonemes : alignment.phonemes,
        visemes: alignment.visemes,
        timingSource: alignment.timingSource,
      };
    },
  };
}

const alignmentSchema = z.object({
  words: z.array(wordTimingSchema),
  phonemes: z.array(phonemeCueSchema),
  visemes: z.array(visemeCueSchema).min(1),
  timingSource: z.enum(["aligned", "estimated"]),
});

function guardLipSync(adapter: PortMap["lipSync"], ctx: Ctx): PortMap["lipSync"] {
  return {
    info: () => adapter.info(),
    align: async (request, options) => {
      if (!request.text.trim()) throw invalidInput(ctx, "Texte vide à aligner.");
      const alignment = await run(ctx, options, async (o) =>
        check(ctx, "Alignement", alignmentSchema, await adapter.align(request, o)),
      );
      timeline(ctx, "Timings des mots", alignment.words, request.audio.durationMs);
      timeline(ctx, "Timings des phonèmes", alignment.phonemes, request.audio.durationMs);
      timeline(ctx, "Timings des visèmes", alignment.visemes, request.audio.durationMs);
      return alignment;
    },
  };
}

// ── Speech to text ───────────────────────────────────────────────────────────

const transcriptSchema = z.object({
  text: z.string(),
  language: z.string().min(2),
  words: z.array(wordTimingSchema),
  durationMs: z.number().finite().min(0),
});

function guardStt(adapter: PortMap["stt"], ctx: Ctx): PortMap["stt"] {
  return {
    info: () => adapter.info(),
    transcribe: async (request, options) => {
      if (!request.audio.data.byteLength) throw invalidInput(ctx, "Audio vide.");
      const transcript = await run(ctx, options, async (o) =>
        check(ctx, "Transcription", transcriptSchema, await adapter.transcribe(request, o)),
      );
      timeline(
        ctx,
        "Timings des mots",
        transcript.words,
        Math.max(transcript.durationMs, request.audio.durationMs),
      );
      const problems = wordsInText(transcript.words, transcript.text);
      if (problems.length) throw violation(ctx, "Transcription", problems);
      return transcript;
    },
  };
}

// ── Manners ──────────────────────────────────────────────────────────────────

const unit = z.number().min(0).max(1);
const extractionSchema = z.object({
  profile: mannerProfileSchema,
  confidence: z.object({ audio: unit, face: unit, body: unit, verbal: unit, emotion: unit }),
  warnings,
});

function guardManners(adapter: PortMap["manners"], ctx: Ctx): PortMap["manners"] {
  return {
    info: () => adapter.info(),
    extractFromMedia: (request, options) => {
      if (!request.video && !request.voice) {
        return Promise.reject(
          invalidInput(ctx, "Il faut au moins la vidéo de cours ou l'échantillon de voix."),
        );
      }
      return run(ctx, options, async (o) =>
        check(
          ctx,
          "Profil de manières",
          extractionSchema,
          await adapter.extractFromMedia(request, o),
        ),
      );
    },
    generateFromDescription: (request, options) => {
      if (!request.biography.trim()) return Promise.reject(invalidInput(ctx, "Biographie vide."));
      return run(ctx, options, async (o) =>
        check(
          ctx,
          "Profil de manières",
          extractionSchema,
          await adapter.generateFromDescription(request, o),
        ),
      );
    },
  };
}

// ── Tutor (streamed) ─────────────────────────────────────────────────────────

/** Stream events after validation: segments carry every default filled in. */
export type GuardedTutorEvent =
  { type: "segment"; index: number; segment: TutorSegment } | Extract<TutorEvent, { type: "done" }>;
export type GuardedTutor = {
  info(): ProviderInfo;
  respond(request: TutorRequest, options?: CallOptions): AsyncIterable<GuardedTutorEvent>;
};

const doneSchema = z.object({
  type: z.literal("done"),
  check_understanding: z.string().max(300).nullable(),
  global_emotion: z.enum(EMOTIONS),
  usage: z
    .object({
      inputTokens: z.number().int().min(0).optional(),
      outputTokens: z.number().int().min(0).optional(),
    })
    .optional(),
});

function guardTutor(adapter: PortMap["tutor"], ctx: Ctx): GuardedTutor {
  return {
    info: () => adapter.info(),
    respond: (request, options) => stream(adapter, ctx, request, options),
  };
}

/**
 * Re-emits the adapter's stream after checking it: indices 0, 1, 2…, at most
 * maxSegments, then exactly one `done`, and the assembled answer matches
 * tutorResponseSchema. Citations may only point to the excerpts given in the
 * context. The whole stream shares the port's time limit.
 */
async function* stream(
  adapter: PortMap["tutor"],
  ctx: Ctx,
  request: TutorRequest,
  options?: CallOptions,
): AsyncGenerator<GuardedTutorEvent> {
  if (!request.question.trim()) throw invalidInput(ctx, "Question vide.");
  if (request.maxSegments < 1) throw invalidInput(ctx, "maxSegments doit valoir au moins 1.");
  const { signal, aborted, cut } = limit(ctx, options);
  const excerptIds = new Set(request.context.excerpts.map((e) => e.docId));
  let iterator: AsyncIterator<TutorEvent> | undefined;
  const segments: TutorSegment[] = [];
  let finished = false;
  try {
    iterator = adapter.respond(request, { signal })[Symbol.asyncIterator]();
    for (;;) {
      if (signal.aborted) throw signal.reason;
      const next = await Promise.race([settled(iterator.next()), aborted]);
      if (next.done) break;
      const event = next.value as TutorEvent;
      if (finished) throw violation(ctx, "Flux de réponse", ["événement reçu après « done »"]);
      if (event?.type === "segment") {
        if (event.index !== segments.length) {
          throw violation(ctx, "Flux de réponse", [
            `segment ${event.index} reçu au lieu de ${segments.length}`,
          ]);
        }
        if (segments.length >= request.maxSegments) {
          throw violation(ctx, "Flux de réponse", [`plus de ${request.maxSegments} segments`]);
        }
        const segment = check(ctx, `Segment ${event.index}`, tutorSegmentSchema, event.segment);
        const unknown = segment.citations.filter((c) => !excerptIds.has(c.doc_id));
        if (unknown.length) {
          throw violation(
            ctx,
            `Segment ${event.index}`,
            unknown.map((c) => `cite un document absent du contexte (${c.doc_id})`),
          );
        }
        segments.push(segment);
        yield { type: "segment", index: event.index, segment };
      } else if (event?.type === "done") {
        const done = check(ctx, "Fin de réponse", doneSchema, event);
        check(ctx, "Réponse complète", tutorResponseSchema, {
          schema_version: TUTOR_RESPONSE_SCHEMA_VERSION,
          segments,
          check_understanding: done.check_understanding,
          global_emotion: done.global_emotion,
        });
        finished = true;
        yield done;
      } else {
        throw violation(ctx, "Flux de réponse", ["événement de type inconnu"]);
      }
    }
    if (!finished) throw violation(ctx, "Flux de réponse", ["le flux s'est terminé sans « done »"]);
  } catch (error) {
    throw toAiError(error, ctx, cut());
  } finally {
    // Stops the adapter (and its HTTP stream) when the consumer stops early or on
    // error. Not awaited: an adapter stuck in a call must not block the caller.
    if (!finished && iterator?.return) settled(Promise.resolve().then(() => iterator?.return?.()));
  }
}

// ── Embeddings ───────────────────────────────────────────────────────────────

function guardEmbeddings(adapter: PortMap["embeddings"], ctx: Ctx): PortMap["embeddings"] {
  return {
    info: () => adapter.info(),
    embed: async (request, options) => {
      if (!request.texts.length) throw invalidInput(ctx, "Aucun texte à vectoriser.");
      if (request.texts.some((t) => !t.trim())) throw invalidInput(ctx, "Texte vide à vectoriser.");
      const { dimensions, maxBatchSize } = adapter.info();
      const result: Embeddings = { vectors: [], dimensions, model: "" };
      // Large requests are split to the adapter's batch size.
      for (let start = 0; start < request.texts.length; start += maxBatchSize) {
        const texts = request.texts.slice(start, start + maxBatchSize);
        const batch = await run(ctx, options, (o) => adapter.embed({ ...request, texts }, o));
        const problems: string[] = [];
        if (!Array.isArray(batch?.vectors) || batch.vectors.length !== texts.length) {
          problems.push(`${batch?.vectors?.length ?? 0} vecteur(s) pour ${texts.length} texte(s)`);
        } else {
          batch.vectors.forEach((v, i) => {
            if (!Array.isArray(v) || v.length !== dimensions)
              problems.push(
                `vecteur ${start + i} : ${v?.length ?? 0} dimensions au lieu de ${dimensions}`,
              );
            else if (!v.every(Number.isFinite))
              problems.push(`vecteur ${start + i} : valeur non finie`);
          });
        }
        if (batch?.dimensions !== dimensions)
          problems.push(`dimensions ${batch?.dimensions} au lieu de ${dimensions}`);
        if (typeof batch?.model !== "string" || !batch.model) problems.push("modèle non renseigné");
        else if (result.model && batch.model !== result.model)
          problems.push("modèle différent d'un lot à l'autre");
        if (problems.length) throw violation(ctx, "Vecteurs", problems);
        result.vectors.push(...batch.vectors);
        result.model = batch.model;
      }
      return result;
    },
  };
}

// ── Content guard ────────────────────────────────────────────────────────────

const verdictSchema = z
  .object({
    verdict: z.enum(["allow", "redirect", "block"]),
    categories: z.array(z.enum(GUARD_CATEGORIES)),
    reason: z.string(),
    safeReply: z.string().nullable(),
  })
  .refine(
    (v) => v.verdict === "allow" || !!v.safeReply?.trim(),
    "safeReply obligatoire quand la demande n'est pas autorisée",
  );

function guardContent(adapter: PortMap["guard"], ctx: Ctx): PortMap["guard"] {
  return {
    info: () => adapter.info(),
    check: (request, options) =>
      run(ctx, options, async (o) =>
        check(ctx, "Verdict", verdictSchema, await adapter.check(request, o)),
      ),
  };
}

// ── Audio watermark ──────────────────────────────────────────────────────────

function guardWatermark(adapter: PortMap["watermark"], ctx: Ctx): PortMap["watermark"] {
  return {
    info: () => adapter.info(),
    mark: (request, options) =>
      run(ctx, options, async (o) => {
        const result = check(
          ctx,
          "Audio marqué",
          z.object({ audio: audioSchema, method: z.string().min(1), applied: z.boolean() }),
          await adapter.mark(request, o),
        );
        const problems: string[] = [];
        if (result.audio.mimeType !== request.audio.mimeType) problems.push("format audio modifié");
        if (Math.abs(result.audio.durationMs - request.audio.durationMs) > 50)
          problems.push("durée modifiée");
        if (problems.length) throw violation(ctx, "Audio marqué", problems);
        return result;
      }),
    detect: (audio, options) =>
      run(ctx, options, async (o) =>
        check(
          ctx,
          "Détection",
          z.object({ marked: z.boolean(), payload: z.record(z.string(), z.string()).nullable() }),
          await adapter.detect(audio, o),
        ),
      ),
  };
}

// ── Entry point ──────────────────────────────────────────────────────────────

/** What callers receive: the ports, with the guarantees added by the wrappers. */
export type AiPorts = Omit<PortMap, "voice" | "tutor"> & {
  voice: GuardedVoiceProvider;
  tutor: GuardedTutor;
};

export type GuardDeps = { lipSync: () => LipSyncAligner };

export function withContract<P extends PortName>(
  port: P,
  adapter: PortMap[P],
  ctx: Ctx,
  deps: GuardDeps,
): AiPorts[P] {
  const wrappers: { [K in PortName]: (a: PortMap[K]) => AiPorts[K] } = {
    avatar: (a) => guardAvatar(a, ctx),
    voiceCloner: (a) => guardVoiceCloner(a, ctx),
    voice: (a) => guardVoice(a, ctx, deps.lipSync),
    lipSync: (a) => guardLipSync(a, ctx),
    stt: (a) => guardStt(a, ctx),
    manners: (a) => guardManners(a, ctx),
    tutor: (a) => guardTutor(a, ctx),
    embeddings: (a) => guardEmbeddings(a, ctx),
    guard: (a) => guardContent(a, ctx),
    watermark: (a) => guardWatermark(a, ctx),
  };
  return (wrappers[port] as (a: PortMap[P]) => AiPorts[P])(adapter);
}
