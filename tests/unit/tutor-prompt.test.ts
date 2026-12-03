import { describe, expect, it } from "vitest";
import {
  DEFAULT_MANNER_PROFILE,
  mannerProfileIssues,
  validMannerProfileSchema,
  type MannerProfile,
} from "../../src/lib/ai/manner-profile.ts";
import {
  PROMPT_SOURCES_MAX_CHARS,
  PROMPT_VERSION,
  renderSystemPrompt,
  type PromptInput,
} from "../../src/server/tutor/prompt.ts";

function input(overrides: Partial<PromptInput> = {}): PromptInput {
  return {
    teacher: {
      kind: "REAL",
      displayName: "Claire Martin",
      honorific: "Mme",
      era: null,
      subjects: ["Physique-Chimie"],
    },
    level: "Seconde",
    language: "fr",
    manner: structuredClone(DEFAULT_MANNER_PROFILE),
    excerpts: [],
    maxSegments: 8,
    ...overrides,
  };
}

describe("prompt versionné, indépendant du fournisseur", () => {
  it("porte une version datée", () => {
    expect(PROMPT_VERSION).toMatch(/^tutor-fr-\d{4}-\d{2}-\d{2}$/);
  });

  it("décrit l'avatar d'un professeur réel, ses manières et ses limites", () => {
    const prompt = renderSystemPrompt(input());
    expect(prompt).toContain(
      "avatar numérique de Mme Claire Martin, professeur de Physique-Chimie",
    );
    expect(prompt).toContain("élèves de Seconde");
    expect(prompt).toMatch(/ne prétends jamais l'être/);
    expect(prompt).toMatch(/Tu vouvoies l'élève/);
    expect(prompt).toContain("environ 145 mots par minute");
    expect(prompt).toContain("environ 12 par minute, amplitude entre 0.2 et 0.6");
    expect(prompt).toContain("« Vous me suivez ? »");
    expect(prompt).toMatch(/Ne fais jamais un devoir/);
    expect(prompt).toMatch(/au plus 8\)/);
    expect(prompt).toMatch(/Aucun extrait de cours/);
    // Sections, in order.
    const order = ["# Rôle", "# Pédagogie", "# Manières", "# Supports de cours", "# Format"].map(
      (h) => prompt.indexOf(h),
    );
    expect(order.every((p, i) => p >= 0 && (i === 0 || p > order[i - 1]))).toBe(true);
  });

  it("donne les extraits de cours avec leur doc_id exact", () => {
    const prompt = renderSystemPrompt(
      input({ excerpts: [{ docId: "doc_42", title: "ohm.md", text: "  U = R × I  " }] }),
    );
    expect(prompt).toContain("[1] doc_id=doc_42 — ohm.md\nU = R × I");
    expect(prompt).toMatch(/N'invente jamais de citation/);
  });

  it("fait parler une figure historique de son époque, avec une note moderne", () => {
    const manner: MannerProfile = structuredClone(DEFAULT_MANNER_PROFILE);
    manner.verbal.address = "tu";
    manner.verbal.catchphrases = [];
    const prompt = renderSystemPrompt(
      input({
        teacher: {
          kind: "HISTORICAL",
          displayName: "Pythagore",
          honorific: null,
          era: "Grèce antique",
          subjects: ["Mathématiques"],
        },
        level: "4e",
        manner,
      }),
    );
    expect(prompt).toContain("Tu incarnes Pythagore (Grèce antique), figure historique");
    expect(prompt).toContain("`modern_note`");
    expect(prompt).toMatch(/Tu tutoies l'élève/);
    expect(prompt).toContain("`catchphrase_used` reste null");
  });

  it("situe la figure dans le temps et lui donne ses repères biographiques", () => {
    const prompt = renderSystemPrompt(
      input({
        teacher: {
          kind: "HISTORICAL",
          displayName: "Pythagore",
          honorific: null,
          era: "Grèce antique",
          subjects: ["Mathématiques"],
          birthYear: -570,
          deathYear: -495,
          bio: "Fondateur d'une école à Crotone.",
          sources: "Maxime : « Tout est nombre ». " + "x".repeat(PROMPT_SOURCES_MAX_CHARS),
        },
      }),
    );
    expect(prompt).toContain("Tu incarnes Pythagore (570 – 495 av. J.-C., Grèce antique)");
    expect(prompt).toContain("après ta mort (495 av. J.-C.)");
    expect(prompt).toContain(
      "# Repères biographiques (fournis par l'établissement)\nFondateur d'une école à Crotone.\nMaxime",
    );
    // Long sources are cut so that the prompt stays bounded.
    const notes = prompt.split("# Repères biographiques")[1].split("\n# ")[0];
    expect(notes.length).toBeLessThan(PROMPT_SOURCES_MAX_CHARS + 100);
  });

  it("réserve la note moderne aux figures historiques", () => {
    const prompt = renderSystemPrompt(input());
    expect(prompt).toContain("`modern_note` reste toujours null");
    expect(prompt).not.toContain("# Repères biographiques");
  });
});

describe("règles croisées du profil de manières", () => {
  it("accepte le profil par défaut", () => {
    expect(mannerProfileIssues(DEFAULT_MANNER_PROFILE)).toEqual([]);
    expect(validMannerProfileSchema.safeParse(DEFAULT_MANNER_PROFILE).success).toBe(true);
  });

  it("refuse des plages incohérentes", () => {
    const m = structuredClone(DEFAULT_MANNER_PROFILE);
    m.body.amplitude = { min: 0.8, max: 0.3 };
    m.face.gaze = { ...m.face.gaze, towardStudent: 0.8, towardBoard: 0.5 };
    m.body.gestureTypes = { rhythmic: 0.5, deictic: 0.5, iconic: 0.5, metaphoric: 0 };
    const result = validMannerProfileSchema.safeParse(m);
    expect(result.success).toBe(false);
    expect(result.error?.issues.map((i) => i.path.join("."))).toEqual([
      "body.amplitude.min",
      "face.gaze.towardBoard",
      "body.gestureTypes.rhythmic",
    ]);
  });

  it("ignore la répartition des gestes d'un professeur qui n'en fait pas", () => {
    const m = structuredClone(DEFAULT_MANNER_PROFILE);
    m.body.gesturesPerMinute = 0;
    m.body.gestureTypes = { rhythmic: 0, deictic: 0, iconic: 0, metaphoric: 0 };
    expect(mannerProfileIssues(m)).toEqual([]);
  });
});
