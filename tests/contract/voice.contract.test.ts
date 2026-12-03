import { describe, expect, it } from "vitest";
import { VISEMES, timelineProblems } from "../../src/lib/ai/visemes.ts";
import { adapterFor, adapterNames, rawAdapter } from "../../src/server/ai/registry.ts";
import { isAbortError } from "../../src/server/ai/types.ts";
import { fixture } from "../helpers.ts";
import { aiRejection, contractTargets } from "../ai-helpers.ts";

// Contracts of VoiceCloner, VoiceProvider and LipSyncAligner.

const prosody = { rate: 1, pitch: 0, volume: 1, emphasis_words: [] };
const TEXT = "Le carré de l'hypoténuse est égal à la somme des carrés des deux autres côtés.";
const sample = () => ({ path: fixture("voice.wav"), mimeType: "audio/wav", durationMs: 45_000 });

for (const { name, configured } of contractTargets("voiceCloner")) {
  describe.skipIf(!configured)(`VoiceCloner « ${name} »`, () => {
    const cloner = () => adapterFor("voiceCloner", name);
    const request = {
      teacherId: "t1",
      displayName: "Claire Martin",
      language: "fr",
      sample: sample(),
      consentId: "c1",
    };

    it("clone un échantillon puis supprime la voix ; la suppression est idempotente", async () => {
      const voice = await cloner().clone(request);
      expect(voice.voiceId).toMatch(/\S/);
      if (voice.quality !== undefined) expect(voice.quality).toBeGreaterThanOrEqual(0);
      await cloner().deleteVoice(voice.voiceId);
      await cloner().deleteVoice(voice.voiceId);
      await cloner().deleteVoice("voix-inconnue");
    });

    it("la voix clonée est utilisable par la synthèse du même fournisseur", async ({ skip }) => {
      if (!adapterNames("voice").includes(name)) skip();
      const voice = await cloner().clone(request);
      const speech = await adapterFor("voice", name).synthesize({
        voiceId: voice.voiceId,
        text: "Bonjour à tous.",
        language: "fr",
        prosody,
      });
      expect(speech.audio.durationMs).toBeGreaterThan(0);
    });

    it("refuse un échantillon illisible (invalid_input)", async () => {
      const error = await aiRejection(
        cloner().clone({ ...request, sample: { ...sample(), path: fixture("absent.wav") } }),
      );
      expect(error.code).toBe("invalid_input");
    });

    it("respecte l'annulation", async () => {
      await expect(
        rawAdapter("voiceCloner", name).clone(request, { signal: AbortSignal.abort() }),
      ).rejects.toSatisfy(isAbortError);
    });
  });
}

for (const { name, configured } of contractTargets("voice")) {
  describe.skipIf(!configured)(`VoiceProvider « ${name} »`, () => {
    const voice = () => adapterFor("voice", name);

    it("liste des voix de bibliothèque dans la langue demandée", async () => {
      const voices = await voice().listVoices("fr");
      expect(voices.length).toBeGreaterThan(0);
      for (const v of voices) expect(v.languages).toContain("fr");
    });

    it("synthétise l'audio avec des timings de mots et de visèmes ordonnés, dans la durée", async () => {
      const [library] = await voice().listVoices("fr");
      const speech = await voice().synthesize({
        voiceId: library.id,
        text: TEXT,
        language: "fr",
        prosody,
      });
      const { durationMs } = speech.audio;
      expect(speech.audio.data.byteLength).toBeGreaterThan(0);
      expect(durationMs).toBeGreaterThan(1000);
      expect(speech.words.length).toBeGreaterThan(5);
      expect(speech.visemes.length).toBeGreaterThan(5);
      for (const cues of [speech.words, speech.phonemes, speech.visemes])
        expect(timelineProblems(cues, durationMs)).toEqual([]);
      for (const cue of speech.visemes) expect(VISEMES).toContain(cue.viseme);
      // The mouth moves during most of the speech (not a single cue).
      const spoken = speech.visemes
        .filter((v) => v.viseme !== "sil")
        .reduce((n, v) => n + v.end - v.start, 0);
      expect(spoken / durationMs).toBeGreaterThan(0.3);
      expect(["provider", "aligned", "estimated"]).toContain(speech.timingSource);
    });

    it("refuse un texte vide (invalid_input)", async () => {
      const error = await aiRejection(
        voice().synthesize({ voiceId: "x", text: "  ", language: "fr", prosody }),
      );
      expect(error.code).toBe("invalid_input");
    });

    it("respecte l'annulation", async () => {
      const raw = rawAdapter("voice", name);
      await expect(
        raw.synthesize(
          { voiceId: "x", text: TEXT, language: "fr", prosody },
          { signal: AbortSignal.abort() },
        ),
      ).rejects.toSatisfy(isAbortError);
    });
  });
}

for (const { name, configured } of contractTargets("lipSync")) {
  describe.skipIf(!configured)(`LipSyncAligner « ${name} »`, () => {
    it("aligne des visèmes sur l'audio et le texte", async () => {
      const speech = await adapterFor("voice", "mock").synthesize({
        voiceId: "mock-medium",
        text: TEXT,
        language: "fr",
        prosody,
      });
      const alignment = await adapterFor("lipSync", name).align({
        audio: speech.audio,
        text: TEXT,
        language: "fr",
      });
      expect(alignment.visemes.length).toBeGreaterThan(5);
      expect(timelineProblems(alignment.visemes, speech.audio.durationMs)).toEqual([]);
      expect(["aligned", "estimated"]).toContain(alignment.timingSource);
    });

    it("respecte l'annulation", async () => {
      const speech = await adapterFor("voice", "mock").synthesize({
        voiceId: "mock-medium",
        text: TEXT,
        language: "fr",
        prosody,
      });
      await expect(
        rawAdapter("lipSync", name).align(
          { audio: speech.audio, text: TEXT, language: "fr" },
          { signal: AbortSignal.abort() },
        ),
      ).rejects.toSatisfy(isAbortError);
    });
  });
}
