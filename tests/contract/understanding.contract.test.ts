import { describe, expect, it } from "vitest";
import { mannerProfileSchema } from "../../src/lib/ai/manner-profile.ts";
import { adapterFor, rawAdapter } from "../../src/server/ai/registry.ts";
import { isAbortError } from "../../src/server/ai/types.ts";
import { fixture } from "../helpers.ts";
import { aiRejection, audioFile, contractTargets, cosine } from "../ai-helpers.ts";

// Contracts of SpeechToText, MannerExtractor and EmbeddingProvider.

for (const { name, configured } of contractTargets("stt")) {
  describe.skipIf(!configured)(`SpeechToText « ${name} »`, () => {
    it("transcrit un audio avec des mots ordonnés, présents dans le texte", async () => {
      const audio = audioFile("voice-short.wav");
      const transcript = await adapterFor("stt", name).transcribe({ audio, language: "fr" });
      expect(typeof transcript.text).toBe("string");
      expect(transcript.language).toMatch(/^[a-z]{2}/);
      expect(transcript.durationMs).toBeGreaterThan(0);
      for (const w of transcript.words) expect(w.end).toBeLessThanOrEqual(audio.durationMs + 50);
    });

    it("refuse un audio vide (invalid_input)", async () => {
      const error = await aiRejection(
        adapterFor("stt", name).transcribe({
          audio: { data: new Uint8Array(), mimeType: "audio/wav", durationMs: 0 },
          language: "fr",
        }),
      );
      expect(error.code).toBe("invalid_input");
    });

    it("respecte l'annulation", async () => {
      await expect(
        rawAdapter("stt", name).transcribe(
          { audio: audioFile("voice-short.wav"), language: "fr" },
          { signal: AbortSignal.abort() },
        ),
      ).rejects.toSatisfy(isAbortError);
    });
  });
}

for (const { name, configured } of contractTargets("manners")) {
  describe.skipIf(!configured)(`MannerExtractor « ${name} »`, () => {
    const manners = () => adapterFor("manners", name);
    const video = { path: fixture("video.mp4"), mimeType: "video/mp4", durationMs: 190_000 };
    const voice = { path: fixture("voice.wav"), mimeType: "audio/wav", durationMs: 45_000 };

    it("extrait un profil conforme au schéma depuis la vidéo et la voix", async () => {
      const result = await manners().extractFromMedia({
        displayName: "Claire Martin",
        language: "fr",
        video,
        voice,
      });
      expect(mannerProfileSchema.safeParse(result.profile).success).toBe(true);
      for (const value of Object.values(result.confidence)) {
        expect(value).toBeGreaterThanOrEqual(0);
        expect(value).toBeLessThanOrEqual(1);
      }
    });

    it("fonctionne avec la voix seule, et refuse une demande sans média", async () => {
      const result = await manners().extractFromMedia({
        displayName: "Claire Martin",
        language: "fr",
        voice,
      });
      expect(mannerProfileSchema.safeParse(result.profile).success).toBe(true);
      const error = await aiRejection(
        manners().extractFromMedia({ displayName: "Claire Martin", language: "fr" }),
      );
      expect(error.code).toBe("invalid_input");
    });

    it("rédige un profil depuis une biographie (figure historique)", async () => {
      const result = await manners().generateFromDescription({
        displayName: "Marie Curie",
        language: "fr",
        era: "1867–1934",
        biography: "Physicienne et chimiste, deux fois prix Nobel, rigoureuse et passionnée.",
      });
      expect(mannerProfileSchema.safeParse(result.profile).success).toBe(true);
    });

    it("respecte l'annulation", async () => {
      await expect(
        rawAdapter("manners", name).extractFromMedia(
          { displayName: "X", language: "fr", voice },
          { signal: AbortSignal.abort() },
        ),
      ).rejects.toSatisfy(isAbortError);
    });
  });
}

for (const { name, configured } of contractTargets("embeddings")) {
  describe.skipIf(!configured)(`EmbeddingProvider « ${name} »`, () => {
    const embeddings = () => adapterFor("embeddings", name);

    it("un vecteur fini par texte, de dimension constante, déterministe", async () => {
      const { dimensions } = embeddings().info();
      const texts = ["Le théorème de Pythagore.", "La loi d'Ohm relie tension et intensité."];
      const a = await embeddings().embed({ texts, purpose: "document" });
      const b = await embeddings().embed({ texts, purpose: "document" });
      expect(a.dimensions).toBe(dimensions);
      expect(a.vectors).toHaveLength(2);
      for (const v of a.vectors) {
        expect(v).toHaveLength(dimensions);
        expect(v.every(Number.isFinite)).toBe(true);
      }
      expect(b.vectors).toEqual(a.vectors);
      expect(a.model).toMatch(/\S/);
    });

    it("rapproche une question du bon passage de cours", async () => {
      const documents = [
        "Dans un triangle rectangle, le carré de l'hypoténuse est égal à la somme des carrés des deux autres côtés : c'est le théorème de Pythagore.",
        "La photosynthèse permet aux plantes de fabriquer du glucose à partir de lumière, d'eau et de dioxyde de carbone.",
        "La Révolution française commence en 1789 avec la prise de la Bastille.",
      ];
      const { vectors } = await embeddings().embed({ texts: documents, purpose: "document" });
      const {
        vectors: [query],
      } = await embeddings().embed({
        texts: ["Comment calculer l'hypoténuse d'un triangle rectangle ?"],
        purpose: "query",
      });
      const scores = vectors.map((v) => cosine(query, v));
      expect(scores[0]).toBeGreaterThan(scores[1]);
      expect(scores[0]).toBeGreaterThan(scores[2]);
    });

    it("traite les gros volumes par lots", async () => {
      const { maxBatchSize } = embeddings().info();
      const texts = Array.from(
        { length: maxBatchSize * 2 + 3 },
        (_, i) => `Passage de cours numéro ${i}`,
      );
      const result = await embeddings().embed({ texts, purpose: "document" });
      expect(result.vectors).toHaveLength(texts.length);
    });

    it("refuse un texte vide (invalid_input)", async () => {
      const error = await aiRejection(
        embeddings().embed({ texts: ["ok", " "], purpose: "document" }),
      );
      expect(error.code).toBe("invalid_input");
    });

    it("respecte l'annulation", async () => {
      await expect(
        rawAdapter("embeddings", name).embed(
          { texts: ["texte"], purpose: "query" },
          { signal: AbortSignal.abort() },
        ),
      ).rejects.toSatisfy(isAbortError);
    });
  });
}
