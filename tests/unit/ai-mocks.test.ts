import { describe, expect, it } from "vitest";
import { inspectGlb } from "../../src/server/ai/formats/glb.ts";
import { adapterFor } from "../../src/server/ai/registry.ts";
import { fixture } from "../helpers.ts";
import { audioFile, collect, tutorRequest } from "../ai-helpers.ts";

// Behavior specific to the demonstration adapters (beyond the shared contract).

const prosody = { rate: 1, pitch: 0, volume: 1, emphasis_words: [] };

describe("adaptateurs de démonstration", () => {
  it("se déclarent comme simulations", () => {
    for (const port of ["avatar", "voice", "tutor", "embeddings", "guard"] as const) {
      expect(adapterFor(port, "mock").info()).toMatchObject({ provider: "mock", simulated: true });
    }
  });

  it("la reconnaissance vocale relit le texte prononcé par la voix de démonstration", async () => {
    const text = "Pourquoi le ciel est-il bleu ?";
    const speech = await adapterFor("voice", "mock").synthesize({
      voiceId: "mock-claire",
      text,
      language: "fr",
      prosody,
    });
    const transcript = await adapterFor("stt", "mock").transcribe({
      audio: speech.audio,
      language: "fr",
    });
    expect(transcript.text).toBe(text);
    expect(transcript.words.map((w) => w.word)).toEqual([
      "Pourquoi",
      "le",
      "ciel",
      "est-il",
      "bleu",
    ]);
  });

  it("un autre audio donne la question type, avec une confiance faible", async () => {
    const transcript = await adapterFor("stt", "mock").transcribe({
      audio: audioFile("voice-short.wav"),
      language: "fr",
    });
    expect(transcript.text).toMatch(/expliquer/);
    expect(transcript.words.every((w) => w.confidence === 0.5)).toBe(true);
  });

  it("un débit plus rapide raccourcit l'audio", async () => {
    const voice = adapterFor("voice", "mock");
    const text = "Nous allons voir ensemble la loi d'Ohm.";
    const slow = await voice.synthesize({
      voiceId: "mock-grave",
      text,
      language: "fr",
      prosody: { ...prosody, rate: 0.75 },
    });
    const fast = await voice.synthesize({
      voiceId: "mock-grave",
      text,
      language: "fr",
      prosody: { ...prosody, rate: 1.5 },
    });
    expect(fast.audio.durationMs).toBeLessThan(slow.audio.durationMs);
  });

  it("le clonage donne le même identifiant pour le même échantillon", async () => {
    const cloner = adapterFor("voiceCloner", "mock");
    const request = {
      teacherId: "t",
      displayName: "X",
      language: "fr",
      consentId: "c",
      sample: { path: fixture("voice.wav"), mimeType: "audio/wav" },
    };
    const a = await cloner.clone(request);
    const b = await cloner.clone(request);
    const other = await cloner.clone({
      ...request,
      sample: { ...request.sample, path: fixture("voice-90s.wav") },
    });
    expect(a.voiceId).toBe(b.voiceId);
    expect(other.voiceId).not.toBe(a.voiceId);
  });

  it("l'avatar varie selon la personne, et devient une statue pour une figure historique", async () => {
    const avatar = adapterFor("avatar", "mock");
    const reference = { reference: { path: fixture("face.png"), mimeType: "image/png" } };
    const curie = await avatar.generate({
      teacherKind: "HISTORICAL",
      displayName: "Marie Curie",
      source: reference,
    });
    const curie2 = await avatar.generate({
      teacherKind: "HISTORICAL",
      displayName: "Marie Curie",
      source: reference,
    });
    const hugo = await avatar.generate({
      teacherKind: "HISTORICAL",
      displayName: "Victor Hugo",
      source: reference,
    });
    expect(curie2.glb).toEqual(curie.glb);
    expect(hugo.glb).not.toEqual(curie.glb);
    expect(inspectGlb(curie.glb).generator).toMatch(/BEAI/i);
  });

  describe("tuteur", () => {
    const segmentsOf = async (request: ReturnType<typeof tutorRequest>) => {
      const { events, error } = await collect(adapterFor("tutor", "mock").respond(request));
      expect(error).toBeNull();
      return events.flatMap((e) => (e.type === "segment" ? [e.segment] : []));
    };

    it("choisit la réponse selon la question et tutoie ou vouvoie selon le profil", async () => {
      const vous = await segmentsOf(tutorRequest("Le théorème de Pythagore ?"));
      expect(vous.map((s) => s.text).join(" ")).toMatch(/Regardez ce triangle/);

      const request = tutorRequest("Le théorème de Pythagore ?");
      request.context.manner.verbal.address = "tu";
      const tu = await segmentsOf(request);
      expect(tu.map((s) => s.text).join(" ")).toMatch(/Regarde ce triangle/);
    });

    it("cite le premier extrait de cours et place un tic de langage", async () => {
      const segments = await segmentsOf(
        tutorRequest("Explique la loi d'Ohm", {
          excerpts: [
            {
              docId: "doc-7",
              title: "Électricité, chapitre 2",
              text: "La tension se mesure en volts. Elle se note U.",
              score: 0.8,
            },
          ],
        }),
      );
      expect(segments[1]).toMatchObject({
        citations: [{ doc_id: "doc-7", quote: "La tension se mesure en volts." }],
      });
      expect(segments.at(-1)?.catchphrase_used).toBe("Vous me suivez ?");
    });

    it("ajoute une note moderne pour une figure historique", async () => {
      const request = tutorRequest("Le théorème de Pythagore ?");
      request.context.teacher = {
        ...request.context.teacher,
        kind: "HISTORICAL",
        displayName: "Pythagore",
        era: "VIe s. av. J.-C.",
      };
      const segments = await segmentsOf(request);
      // Pythagore's own script puts the note on the segment it corrects.
      const notes = segments.flatMap((s) => (s.modern_note ? [s.modern_note] : []));
      expect(notes).toHaveLength(1);
      expect(notes[0]).toMatch(/Babylone/);
    });

    const pythagore = (question: string) => {
      const request = tutorRequest(question);
      request.context.teacher = {
        ...request.context.teacher,
        kind: "HISTORICAL",
        displayName: "Pythagore",
        era: "Grèce antique",
        birthYear: -570,
        deathYear: -495,
      };
      return segmentsOf(request);
    };

    it("fait parler Pythagore de son époque et corrige ce qui est dépassé", async () => {
      const nombres = await pythagore("Est-ce que tout est nombre ? Et la racine de 2 ?");
      expect(nombres.map((s) => s.text).join(" ")).toMatch(/pythagoriciens|Crotone|disciples/);
      expect(nombres.find((s) => s.modern_note)?.modern_note).toMatch(/irrationnel/);

      const cosmos = await pythagore("Comment tourne la Terre autour du Soleil ?");
      expect(cosmos.find((s) => s.modern_note)?.modern_note).toMatch(/Soleil|ellip/);
    });

    it("reconnaît une notion découverte après la mort du personnage", async () => {
      const ohm = await pythagore("Explique-moi la loi d'Ohm");
      expect(ohm[0].text).toMatch(/de mon temps, on ne connaissait pas l'électricité/);
      expect(ohm.at(-1)?.modern_note).toMatch(/U = R × I|tension/);
      expect(ohm.filter((s) => s.modern_note)).toHaveLength(1);
    });

    it("présente la réponse générale dans la voix d'une figure sans script propre", async () => {
      const request = tutorRequest("Le théorème de Pythagore ?");
      request.context.teacher = { ...request.context.teacher, kind: "HISTORICAL", displayName: "Hypatie", era: "Alexandrie" };
      const segments = await segmentsOf(request);
      expect(segments[0].text).toMatch(/de mon temps/);
      expect(segments.some((s) => s.modern_note)).toBe(true);
    });
  });
});
