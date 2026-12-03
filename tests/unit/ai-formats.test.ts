import { describe, expect, it } from "vitest";
import { DEFAULT_MANNER_PROFILE, mannerProfileSchema } from "../../src/lib/ai/manner-profile.ts";
import { tutorResponseJsonSchema, tutorSegmentSchema } from "../../src/lib/ai/tutor-response.ts";
import {
  ARKIT_BLENDSHAPES,
  RHUBARB_TO_VISEME,
  VISEMES,
  normalizeBoneName,
  timelineProblems,
} from "../../src/lib/ai/visemes.ts";
import { buildMannequinGlb } from "../../src/server/ai/adapters/mock/mannequin.ts";
import { SCRIPTS } from "../../src/server/ai/adapters/mock/tutor-scripts.ts";
import {
  GlbBuilder,
  GlbError,
  avatarContractProblems,
  inspectGlb,
} from "../../src/server/ai/formats/glb.ts";
import { estimateTimings, tokenize, wordsOf } from "../../src/lib/ai/text-timing.ts";
import {
  encodeWav,
  isWav,
  parseWav,
  readWavChunk,
  withWavChunk,
} from "../../src/server/ai/formats/wav.ts";

describe("schémas partagés", () => {
  it("52 expressions ARKit et 15 visèmes, sans doublon", () => {
    expect(new Set(ARKIT_BLENDSHAPES).size).toBe(52);
    expect(new Set(VISEMES).size).toBe(15);
  });

  it("chaque forme de bouche Rhubarb a son visème", () => {
    for (const shape of "ABCDEFGHX") expect(VISEMES).toContain(RHUBARB_TO_VISEME[shape]);
  });

  it("les noms d'os Mixamo se lisent avec ou sans préfixe", () => {
    expect(normalizeBoneName("mixamorig:Hips")).toBe("Hips");
    expect(normalizeBoneName("mixamorig1_LeftHand")).toBe("LeftHand");
    expect(normalizeBoneName("Spine2")).toBe("Spine2");
  });

  it("détecte chevauchements et dépassements d'une chronologie", () => {
    expect(
      timelineProblems(
        [
          { start: 0, end: 100 },
          { start: 100, end: 200 },
        ],
        200,
      ),
    ).toEqual([]);
    expect(
      timelineProblems(
        [
          { start: 0, end: 150 },
          { start: 100, end: 200 },
        ],
        200,
      ),
    ).toHaveLength(1);
    expect(timelineProblems([{ start: 0, end: 900 }], 200)).toHaveLength(1);
  });

  it("le profil de manières par défaut est valide et les bornes sont appliquées", () => {
    expect(mannerProfileSchema.parse(DEFAULT_MANNER_PROFILE)).toEqual(DEFAULT_MANNER_PROFILE);
    const tooFast = {
      ...DEFAULT_MANNER_PROFILE,
      audio: { ...DEFAULT_MANNER_PROFILE.audio, speechRateWpm: 400 },
    };
    expect(mannerProfileSchema.safeParse(tooFast).success).toBe(false);
  });

  it("les réponses écrites à l'avance respectent le schéma de segment", () => {
    for (const script of SCRIPTS)
      for (const s of script.segments) expect(tutorSegmentSchema.safeParse(s).success).toBe(true);
  });

  it("exporte le JSON Schema de la réponse pour les fournisseurs", () => {
    const schema = tutorResponseJsonSchema() as {
      properties: Record<string, unknown>;
      required: string[];
    };
    expect(Object.keys(schema.properties)).toEqual(
      expect.arrayContaining([
        "schema_version",
        "segments",
        "check_understanding",
        "global_emotion",
      ]),
    );
  });
});

describe("WAV", () => {
  it("encode, relit la durée et transporte des blocs privés", () => {
    const pcm = new Int16Array(16_000); // 1 s at 16 kHz
    const wav = encodeWav(pcm, 16_000, [{ id: "bTST", data: new TextEncoder().encode("bonjour") }]);
    expect(isWav(wav)).toBe(true);
    expect(parseWav(wav)).toMatchObject({
      sampleRate: 16_000,
      channels: 1,
      bitsPerSample: 16,
      durationMs: 1000,
    });
    expect(new TextDecoder().decode(readWavChunk(wav, "bTST") ?? undefined)).toBe("bonjour");

    const marked = withWavChunk(wav, "bWMK", new TextEncoder().encode("{}"));
    expect(parseWav(marked).durationMs).toBe(1000);
    expect(readWavChunk(marked, "bWMK")).not.toBeNull();
    expect(isWav(new Uint8Array([1, 2, 3]))).toBe(false);
  });
});

describe("GLB", () => {
  it("le mannequin de démonstration respecte le contrat d'avatar", () => {
    const summary = inspectGlb(buildMannequinGlb({ seed: 42, look: "person" }));
    expect(avatarContractProblems(summary)).toEqual([]);
    expect(summary.morphTargets).toHaveLength(67);
    expect(summary.externalUris).toEqual([]);
  });

  it("le mannequin est déterministe et varie selon la graine", () => {
    const a = buildMannequinGlb({ seed: 1, look: "person" });
    expect(buildMannequinGlb({ seed: 1, look: "person" })).toEqual(a);
    expect(buildMannequinGlb({ seed: 2, look: "person" })).not.toEqual(a);
    expect(
      avatarContractProblems(inspectGlb(buildMannequinGlb({ seed: 1, look: "statue" }))),
    ).toEqual([]);
  });

  it("liste ce qui manque à un GLB minimal", () => {
    const builder = new GlbBuilder("test");
    builder.node({ name: "racine" });
    const problems = avatarContractProblems(inspectGlb(builder.toGlb()));
    expect(problems.join(" ")).toMatch(/squelette/);
    expect(problems.join(" ")).toMatch(/expressions manquantes \(67\)/);
  });

  it("rejette un fichier qui n'est pas un GLB", () => {
    expect(() => inspectGlb(new TextEncoder().encode("ceci n'est pas un modèle 3D"))).toThrow(
      GlbError,
    );
    const truncated = buildMannequinGlb({ seed: 3, look: "person" }).slice(0, 5000);
    expect(() => inspectGlb(truncated)).toThrow(GlbError);
  });
});

describe("timings estimés depuis le texte", () => {
  const text = "Le théorème de Pythagore, c'est 3 fois rien !";

  it("découpe mots et pauses de ponctuation", () => {
    expect(wordsOf(text)).toEqual([
      "Le",
      "théorème",
      "de",
      "Pythagore",
      "c'est",
      "3",
      "fois",
      "rien",
    ]);
    expect(tokenize(text).filter((t) => t.kind === "pause")).toHaveLength(2);
  });

  it("produit des chronologies ordonnées, un mot par mot du texte", () => {
    const t = estimateTimings(text, { leadMs: 60 });
    expect(t.words.map((w) => w.word)).toEqual(wordsOf(text));
    for (const cues of [t.words, t.phonemes, t.visemes])
      expect(timelineProblems(cues, t.durationMs)).toEqual([]);
    expect(t.words[0].start).toBe(60);
    expect(t.visemes.some((v) => v.viseme === "PP")).toBe(true); // "Pythagore"
  });

  it("parle plus vite quand le débit augmente, et se cale sur une durée imposée", () => {
    const normal = estimateTimings(text).durationMs;
    expect(estimateTimings(text, { rate: 1.5 }).durationMs).toBeLessThan(normal);
    const fitted = estimateTimings(text, { totalMs: 5000 });
    expect(fitted.durationMs).toBe(5000);
    expect(fitted.visemes.at(-1)?.end).toBeLessThanOrEqual(5000);
  });
});
