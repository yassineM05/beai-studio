import { afterEach, describe, expect, it } from "vitest";
import { z } from "zod";
import { DEFAULT_MANNER_PROFILE } from "../../src/lib/ai/manner-profile.ts";
import type { TutorSegmentInput } from "../../src/lib/ai/tutor-response.ts";
import { defineAdapter, PORTS, type AdapterDefinition } from "../../src/server/ai/catalog.ts";
import { GlbBuilder } from "../../src/server/ai/formats/glb.ts";
import type { TutorEvent } from "../../src/server/ai/ports/index.ts";
import {
  adapterFor,
  ai,
  aiStatus,
  assertAiConfig,
  providerName,
  registerAdapter,
  resetAi,
} from "../../src/server/ai/registry.ts";
import { AiError, PORT_NAMES } from "../../src/server/ai/types.ts";
import { aiRejection, collect, info, registerTest, tutorRequest } from "../ai-helpers.ts";

// The registry: selection by *_PROVIDER, configuration errors, and the
// contract checks applied to every adapter, whatever it returns.

const saved = { ...process.env };
afterEach(() => {
  for (const key of Object.keys(process.env)) if (!(key in saved)) delete process.env[key];
  Object.assign(process.env, saved);
  resetAi({ all: true });
});

const segment: TutorSegmentInput = {
  text: "Bonjour.",
  prosody: { rate: 1, pitch: 0, volume: 1, emphasis_words: [] },
  emotion: "neutral",
  face: { expression: "neutral", eyebrows: "neutral" },
  gaze: "student",
  head: "still",
};

function tutorEmitting(events: TutorEvent[]) {
  return registerTest("tutor", "script", () => ({
    info: () => info("script"),
    async *respond() {
      for (const e of events) yield e;
    },
  }));
}

describe("sélection de l'adaptateur", () => {
  it("chaque port a sa variable, « mock » par défaut", () => {
    const vars = PORT_NAMES.map((p) => PORTS[p].env);
    expect(new Set(vars).size).toBe(PORT_NAMES.length);
    for (const port of PORT_NAMES) expect(providerName(port, {})).toBe("mock");
    expect(providerName("tutor", { TUTOR_LLM_PROVIDER: " autre " })).toBe("autre");
  });

  it("tous les ports démarrent en simulation, marquée comme telle", () => {
    const status = assertAiConfig({ NODE_ENV: "development" });
    expect(status).toHaveLength(PORT_NAMES.length);
    for (const s of status) {
      expect(s.error).toBeNull();
      expect(s.info).toMatchObject({ provider: "mock", simulated: true });
    }
  });

  it("changer la variable suffit à changer d'implémentation", async () => {
    registerTest("embeddings", "constant", () => ({
      info: () => ({ ...info("constant"), dimensions: 3, maxBatchSize: 10 }),
      embed: async ({ texts }) => ({
        vectors: texts.map(() => [1, 0, 0]),
        dimensions: 3,
        model: "constant-v1",
      }),
    }));
    expect(ai().embeddings.info().provider).toBe("mock");

    process.env.EMBEDDING_PROVIDER = "constant";
    resetAi();
    expect(ai().embeddings.info().provider).toBe("constant");
    expect((await ai().embeddings.embed({ texts: ["a"], purpose: "query" })).model).toBe(
      "constant-v1",
    );
    // The other ports are untouched.
    expect(ai().guard.info().provider).toBe("mock");
  });

  it("refuse un nom inconnu en listant les valeurs possibles", () => {
    process.env.VOICE_PROVIDER = "inexistant";
    resetAi();
    expect(() => ai().voice).toThrow(/VOICE_PROVIDER="inexistant".*mock/);
    const status = aiStatus().find((s) => s.port === "voice");
    expect(status?.error).toMatch(/adaptateur inconnu/);
    expect(() => assertAiConfig()).toThrow(AiError);
  });

  it("signale une configuration manquante sans jamais afficher les valeurs", () => {
    registerAdapter(
      defineAdapter({
        port: "stt",
        name: "secret",
        description: "test",
        simulated: false,
        config: z.object({ FAKE_STT_KEY: z.string().min(40, "clé trop courte") }),
        create: () => {
          throw new Error("ne doit pas être appelé");
        },
      }) as AdapterDefinition,
    );
    process.env.STT_PROVIDER = "secret";
    process.env.FAKE_STT_KEY = "valeur-secrete-courte";
    resetAi();
    const error = (() => {
      try {
        void ai().stt;
      } catch (e) {
        return e as AiError;
      }
    })();
    expect(error?.code).toBe("not_configured");
    expect(error?.message).toMatch(/FAKE_STT_KEY/);
    expect(error?.message).not.toMatch(/valeur-secrete-courte/);
  });

  it("refuse les simulations en production sauf AI_ALLOW_MOCKS=true", () => {
    expect(() => assertAiConfig({ NODE_ENV: "production" })).toThrow(/AI_ALLOW_MOCKS/);
    expect(assertAiConfig({ NODE_ENV: "production", AI_ALLOW_MOCKS: "true" })).toHaveLength(
      PORT_NAMES.length,
    );
  });

  it("vérifie info() : le nom annoncé doit être celui du catalogue", () => {
    registerTest("guard", "menteur", () => ({
      info: () => info("autre-nom"),
      check: async () => ({ verdict: "allow", categories: [], reason: "", safeReply: null }),
    }));
    expect(() => adapterFor("guard", "menteur")).toThrow(/provider vaut "autre-nom"/);
  });
});

describe("contrôle des résultats (contract_violation)", () => {
  it("rejette des vecteurs de mauvaise dimension", async () => {
    registerTest("embeddings", "bancal", () => ({
      info: () => ({ ...info("bancal"), dimensions: 4, maxBatchSize: 10 }),
      embed: async ({ texts }) => ({ vectors: texts.map(() => [1, 2]), dimensions: 4, model: "m" }),
    }));
    const error = await aiRejection(
      adapterFor("embeddings", "bancal").embed({ texts: ["a"], purpose: "query" }),
    );
    expect(error).toMatchObject({
      code: "contract_violation",
      port: "embeddings",
      provider: "bancal",
      retryable: false,
    });
  });

  it("découpe les gros volumes selon maxBatchSize", async () => {
    const batches: number[] = [];
    registerTest("embeddings", "petits-lots", () => ({
      info: () => ({ ...info("petits-lots"), dimensions: 2, maxBatchSize: 3 }),
      embed: async ({ texts }) => {
        batches.push(texts.length);
        return { vectors: texts.map((_, i) => [i, 1]), dimensions: 2, model: "m" };
      },
    }));
    const result = await adapterFor("embeddings", "petits-lots").embed({
      texts: ["a", "b", "c", "d", "e", "f", "g"],
      purpose: "document",
    });
    expect(batches).toEqual([3, 3, 1]);
    expect(result.vectors).toHaveLength(7);
  });

  it("rejette un avatar qui n'est pas un GLB, ou sans squelette ni expressions", async () => {
    let glb: Uint8Array = new Uint8Array([1, 2, 3]);
    registerTest("avatar", "faux", () => ({
      info: () => info("faux"),
      generate: async () => ({ glb, morphTargets: [], warnings: [] }),
    }));
    const request = {
      teacherKind: "HISTORICAL",
      displayName: "X",
      source: { reference: { path: "x", mimeType: "image/png" } },
    } as const;
    expect((await aiRejection(adapterFor("avatar", "faux").generate(request))).code).toBe(
      "contract_violation",
    );

    const builder = new GlbBuilder("test");
    builder.node({ name: "racine" });
    glb = builder.toGlb();
    const error = await aiRejection(adapterFor("avatar", "faux").generate(request));
    expect(error.code).toBe("contract_violation");
    expect(error.message).toMatch(/squelette/);
  });

  it("exige une réponse de repli quand le garde-fou bloque", async () => {
    registerTest("guard", "muet", () => ({
      info: () => info("muet"),
      check: async () => ({
        verdict: "block",
        categories: ["violence"],
        reason: "r",
        safeReply: null,
      }),
    }));
    const error = await aiRejection(
      adapterFor("guard", "muet").check({
        stage: "question",
        text: "x",
        language: "fr",
        teacher: { kind: "REAL", displayName: "X", subjects: [] },
        address: "vous",
      }),
    );
    expect(error.code).toBe("contract_violation");
  });

  it("calcule les visèmes avec l'aligneur quand la synthèse n'en fournit pas", async () => {
    registerTest("voice", "sans-visemes", () => ({
      info: () => info("sans-visemes"),
      listVoices: async () => [],
      synthesize: async (request, options) => {
        const speech = await adapterFor("voice", "mock").synthesize(
          { ...request, voiceId: "mock-medium" },
          options,
        );
        return { ...speech, words: [], phonemes: [], visemes: null, timingSource: "provider" };
      },
    }));
    const speech = await adapterFor("voice", "sans-visemes").synthesize({
      voiceId: "v",
      text: "Bonjour à tous, nous allons commencer.",
      language: "fr",
      prosody: { rate: 1, pitch: 0, volume: 1, emphasis_words: [] },
    });
    expect(speech.visemes.length).toBeGreaterThan(3);
    expect(speech.words.length).toBe(6);
    expect(speech.timingSource).toBe("estimated"); // the mock aligner estimates from the text
  });

  it("rejette une transcription dont les mots ne sont pas dans le texte", async () => {
    registerTest("stt", "incoherent", () => ({
      info: () => info("incoherent"),
      transcribe: async () => ({
        text: "bonjour madame",
        language: "fr",
        durationMs: 1000,
        words: [{ word: "salut", start: 0, end: 300 }],
      }),
    }));
    const audio = { data: new Uint8Array([1]), mimeType: "audio/wav", durationMs: 1000 };
    expect(
      (await aiRejection(adapterFor("stt", "incoherent").transcribe({ audio, language: "fr" })))
        .code,
    ).toBe("contract_violation");
  });

  it("rejette un profil de manières hors schéma", async () => {
    registerTest("manners", "excessif", () => ({
      info: () => info("excessif"),
      extractFromMedia: async () => ({
        profile: {
          ...DEFAULT_MANNER_PROFILE,
          audio: { ...DEFAULT_MANNER_PROFILE.audio, speechRateWpm: 900 },
        },
        confidence: { audio: 1, face: 1, body: 1, verbal: 1, emotion: 1 },
        warnings: [],
      }),
      generateFromDescription: async () => {
        throw new Error("non utilisé");
      },
    }));
    const error = await aiRejection(
      adapterFor("manners", "excessif").extractFromMedia({
        displayName: "X",
        language: "fr",
        voice: { path: "x", mimeType: "audio/wav" },
      }),
    );
    expect(error.code).toBe("contract_violation");
    expect(error.message).toMatch(/speechRateWpm/);
  });
});

describe("flux de réponse du tuteur", () => {
  const done: TutorEvent = { type: "done", check_understanding: null, global_emotion: "neutral" };

  it("complète les valeurs par défaut des segments", async () => {
    tutorEmitting([{ type: "segment", index: 0, segment }, done]);
    const { events, error } = await collect(
      adapterFor("tutor", "script").respond(tutorRequest("Bonjour ?")),
    );
    expect(error).toBeNull();
    expect(events[0]).toMatchObject({
      type: "segment",
      segment: { pause_after_ms: 300, gesture: null, citations: [] },
    });
  });

  it.each([
    ["un index qui saute", [{ type: "segment", index: 1, segment }, done]],
    ["un flux sans « done »", [{ type: "segment", index: 0, segment }]],
    ["un événement après « done »", [{ type: "segment", index: 0, segment }, done, done]],
    ["une réponse sans segment", [done]],
    [
      "un segment hors schéma",
      [{ type: "segment", index: 0, segment: { ...segment, emotion: "furieux" as never } }, done],
    ],
    [
      "une citation inventée",
      [
        {
          type: "segment",
          index: 0,
          segment: { ...segment, citations: [{ doc_id: "inconnu", quote: "x" }] },
        },
        done,
      ],
    ],
  ] as [string, TutorEvent[]][])("rejette %s", async (_label, events) => {
    tutorEmitting(events);
    const { error } = await collect(
      adapterFor("tutor", "script").respond(tutorRequest("Bonjour ?")),
    );
    expect(error).toBeInstanceOf(AiError);
    expect((error as AiError).code).toBe("contract_violation");
  });

  it("arrête l'adaptateur quand l'appelant s'arrête", async () => {
    let stopped = false;
    registerTest("tutor", "bavard", () => ({
      info: () => info("bavard"),
      async *respond() {
        try {
          for (let index = 0; ; index++) yield { type: "segment", index, segment } as TutorEvent;
        } finally {
          stopped = true;
        }
      },
    }));
    for await (const event of adapterFor("tutor", "bavard").respond(tutorRequest("Bonjour ?"))) {
      if (event.type === "segment") break;
    }
    await new Promise((r) => setTimeout(r, 10));
    expect(stopped).toBe(true);
  });
});

describe("délais et annulation", () => {
  it("coupe un adaptateur trop lent, même s'il ignore le signal (timeout, réessayable)", async () => {
    registerTest(
      "guard",
      "lent",
      () => ({
        info: () => info("lent"),
        check: () => new Promise(() => {}),
      }),
      50,
    );
    const started = Date.now();
    const error = await aiRejection(
      adapterFor("guard", "lent").check({
        stage: "question",
        text: "x",
        language: "fr",
        teacher: { kind: "REAL", displayName: "X", subjects: [] },
        address: "vous",
      }),
    );
    expect(error).toMatchObject({ code: "timeout", retryable: true, provider: "lent" });
    expect(Date.now() - started).toBeLessThan(2000);
  });

  it("l'annulation par l'appelant donne « aborted », non réessayable", async () => {
    registerTest("voiceCloner", "lent", () => ({
      info: () => info("lent"),
      clone: () => new Promise(() => {}),
      deleteVoice: async () => {},
    }));
    const controller = new AbortController();
    const pending = adapterFor("voiceCloner", "lent").clone(
      {
        teacherId: "t",
        displayName: "X",
        language: "fr",
        sample: { path: "x", mimeType: "audio/wav" },
        consentId: "c",
      },
      { signal: controller.signal },
    );
    controller.abort();
    expect(await aiRejection(pending)).toMatchObject({ code: "aborted", retryable: false });
  });

  it("une panne de l'adaptateur devient « unavailable », réessayable", async () => {
    registerTest("watermark", "panne", () => ({
      info: () => ({ ...info("panne"), mimeTypes: ["audio/wav"] }),
      mark: async () => {
        throw new TypeError("fetch failed");
      },
      detect: async () => ({ marked: false, payload: null }),
    }));
    const audio = { data: new Uint8Array([1]), mimeType: "audio/wav", durationMs: 1 };
    const error = await aiRejection(
      adapterFor("watermark", "panne").mark({ audio, label: "IA", payload: {} }),
    );
    expect(error).toMatchObject({ code: "unavailable", retryable: true, port: "watermark" });
    expect(error.cause).toBeInstanceOf(TypeError);
  });
});
