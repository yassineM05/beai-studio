import { createReadStream } from "node:fs";
import { createHash } from "node:crypto";
import type { Viseme, VisemeCue } from "../../../../lib/ai/visemes.ts";
import { encodeWav, isWav, parseWav, readWavChunk } from "../../formats/wav.ts";
import { estimateTimings } from "../../../../lib/ai/text-timing.ts";
import type {
  Alignment,
  AlignRequest,
  CloneVoiceRequest,
  ClonedVoice,
  LibraryVoice,
  LipSyncAligner,
  SpeechRequest,
  SpeechResult,
  SpeechToText,
  TranscribeRequest,
  Transcript,
  VoiceCloner,
  VoiceProvider,
} from "../../ports/index.ts";
import { AiError, sleep, throwIfAborted, type CallOptions } from "../../types.ts";
import { hash32, mockInfo, seededRandom } from "./util.ts";

// Demonstration voice stack. The "speech" is a hum that follows the estimated
// viseme timeline (voiced vowels, noisy consonants, silences), so lip sync and
// playback can be tested end to end. The text is stored in a private WAV chunk
// so the mock speech-to-text can read it back.

const SAMPLE_RATE = 16_000;
/** Private RIFF chunk carrying {text, language} for the mock STT. */
export const MOCK_TEXT_CHUNK = "bEAI";

const LIBRARY: (LibraryVoice & { f0: number })[] = [
  {
    id: "mock-grave",
    label: "Grave et posée",
    description: "Voix d'homme grave, débit lent.",
    gender: "masculine",
    languages: ["fr", "en"],
    f0: 105,
  },
  {
    id: "mock-medium",
    label: "Médium chaleureuse",
    description: "Voix médium, ton bienveillant.",
    gender: "neutral",
    languages: ["fr", "en", "ar"],
    f0: 150,
  },
  {
    id: "mock-claire",
    label: "Claire et dynamique",
    description: "Voix de femme claire, débit vif.",
    gender: "feminine",
    languages: ["fr", "en", "es"],
    f0: 205,
  },
  {
    id: "mock-solennelle",
    label: "Lente et solennelle",
    description: "Voix âgée, pour les figures de l'Antiquité.",
    gender: "masculine",
    languages: ["fr", "en"],
    f0: 95,
  },
];

function baseFrequency(voiceId: string): number {
  const library = LIBRARY.find((v) => v.id === voiceId);
  return library ? library.f0 : 100 + (hash32(voiceId) % 120);
}

const VOWEL_HARMONICS: Partial<Record<Viseme, number[]>> = {
  aa: [1, 0.9, 0.8, 0.5, 0.3, 0.15],
  E: [1, 0.6, 0.3, 0.5, 0.4, 0.2],
  I: [1, 0.3, 0.1, 0.3, 0.5, 0.4],
  O: [1, 0.9, 0.4, 0.15, 0.08, 0.04],
  U: [1, 0.5, 0.15, 0.05, 0.02, 0.01],
};

/** Renders the viseme timeline as a 16 kHz mono signal. */
function render(
  visemes: VisemeCue[],
  durationMs: number,
  f0: number,
  volume: number,
  pitchSemitones: number,
): Int16Array {
  const n = Math.max(1, Math.ceil((durationMs / 1000) * SAMPLE_RATE));
  const out = new Float32Array(n);
  const random = seededRandom(Math.round(f0 * 1000 + durationMs));
  const phases = new Array(6).fill(0);
  const base = f0 * 2 ** (pitchSemitones / 12);
  const fade = Math.round(0.006 * SAMPLE_RATE);

  for (const cue of visemes) {
    const start = Math.floor((cue.start / 1000) * SAMPLE_RATE);
    const end = Math.min(n, Math.floor((cue.end / 1000) * SAMPLE_RATE));
    const harmonics = VOWEL_HARMONICS[cue.viseme];
    for (let i = start; i < end; i++) {
      const t = i / SAMPLE_RATE;
      const env = Math.min(1, (i - start) / fade, (end - i) / fade);
      // Gentle declination and vibrato so it doesn't sound like a pure tone.
      const f = base * (1 - 0.06 * (i / n)) * (1 + 0.03 * Math.sin(2 * Math.PI * 4.5 * t));
      let s = 0;
      if (harmonics) {
        harmonics.forEach((w, h) => {
          phases[h] += (2 * Math.PI * f * (h + 1)) / SAMPLE_RATE;
          s += w * Math.sin(phases[h]);
        });
        s *= 0.12;
      } else if (cue.viseme === "nn" || cue.viseme === "RR") {
        phases[0] += (2 * Math.PI * f) / SAMPLE_RATE;
        s = 0.1 * Math.sin(phases[0]) + (cue.viseme === "RR" ? 0.02 * (random() - 0.5) : 0);
      } else if (cue.viseme === "SS" || cue.viseme === "CH") {
        s = 0.05 * (random() - 0.5);
      } else if (cue.viseme === "FF" || cue.viseme === "TH") {
        s = 0.03 * (random() - 0.5);
      } else if (cue.viseme === "PP" || cue.viseme === "DD" || cue.viseme === "kk") {
        // Closure then a short burst.
        s = end - i < 0.01 * SAMPLE_RATE ? 0.12 * (random() - 0.5) : 0;
      }
      out[i] += s * env * volume;
    }
  }
  const pcm = new Int16Array(n);
  for (let i = 0; i < n; i++)
    pcm[i] = Math.max(-32767, Math.min(32767, Math.round(out[i] * 32767)));
  return pcm;
}

export function createMockVoiceProvider(): VoiceProvider {
  return {
    info: () => mockInfo(["library_voices", "cloned_voices", "visemes", "fr", "en"]),

    async listVoices(language, options) {
      throwIfAborted(options?.signal);
      return LIBRARY.filter((v) => !language || v.languages.includes(language)).map((v) => ({
        id: v.id,
        label: v.label,
        description: v.description,
        gender: v.gender,
        languages: v.languages,
      }));
    },

    async synthesize(request: SpeechRequest, options?: CallOptions): Promise<SpeechResult> {
      throwIfAborted(options?.signal);
      if (!request.text.trim()) throw new AiError("invalid_input", "Texte vide.");
      if (!request.voiceId) throw new AiError("invalid_input", "Voix non précisée.");
      const { rate, pitch, volume, emphasis_words } = request.prosody;
      const timing = estimateTimings(request.text, { rate, emphasis: emphasis_words, leadMs: 60 });
      const durationMs = timing.durationMs + 120;
      const pcm = render(
        timing.visemes,
        durationMs,
        baseFrequency(request.voiceId),
        Math.min(1.5, volume),
        pitch,
      );
      const marker = new TextEncoder().encode(
        JSON.stringify({ text: request.text, language: request.language }),
      );
      const data = encodeWav(pcm, SAMPLE_RATE, [{ id: MOCK_TEXT_CHUNK, data: marker }]);
      return {
        audio: { data, mimeType: "audio/wav", durationMs: parseWav(data).durationMs },
        words: timing.words,
        phonemes: timing.phonemes,
        visemes: timing.visemes,
        timingSource: "estimated",
      };
    },
  };
}

export function createMockVoiceCloner(config: { delayMs: number }): VoiceCloner {
  return {
    info: () => mockInfo(["deletion"]),

    async clone(request: CloneVoiceRequest, options?: CallOptions): Promise<ClonedVoice> {
      throwIfAborted(options?.signal);
      // The id depends on the sample's bytes, like a provider-side voice would.
      const hash = createHash("sha256");
      try {
        for await (const chunk of createReadStream(request.sample.path)) {
          throwIfAborted(options?.signal);
          hash.update(chunk as Buffer);
        }
      } catch (error) {
        if (error instanceof AiError) throw error;
        throw new AiError("invalid_input", "Échantillon de voix illisible.", { cause: error });
      }
      await sleep(config.delayMs, options?.signal);
      return {
        voiceId: `mock-clone-${hash.digest("hex").slice(0, 16)}`,
        quality: 0.5,
        warnings: ["Voix simulée : aucun clonage réel n'a été effectué."],
      };
    },

    async deleteVoice(_voiceId, options) {
      throwIfAborted(options?.signal);
      // Nothing is stored by the mock: deletion always succeeds (idempotent).
    },
  };
}

/** Fallback aligner: timings from the text, stretched to the audio's duration. */
export function createMockLipSync(): LipSyncAligner {
  return {
    info: () => mockInfo(["text_estimate", "fr"]),
    async align(request: AlignRequest, options?: CallOptions): Promise<Alignment> {
      throwIfAborted(options?.signal);
      if (!request.text.trim()) throw new AiError("invalid_input", "Texte vide.");
      const { words, phonemes, visemes } = estimateTimings(request.text, {
        totalMs: request.audio.durationMs,
      });
      return { words, phonemes, visemes, timingSource: "estimated" };
    },
  };
}

const CANNED_QUESTION = "Pouvez-vous m'expliquer à nouveau la dernière notion ?";

/**
 * Speech-to-text stand-in: reads back the text embedded by the mock voice;
 * anything else becomes a fixed question (the classroom also offers typing).
 */
export function createMockSpeechToText(): SpeechToText {
  return {
    info: () => mockInfo(["word_timestamps", "fr"]),
    async transcribe(request: TranscribeRequest, options?: CallOptions): Promise<Transcript> {
      throwIfAborted(options?.signal);
      if (!request.audio.data.byteLength) throw new AiError("invalid_input", "Audio vide.");
      let text = CANNED_QUESTION;
      let language = request.language;
      if (isWav(request.audio.data)) {
        const marker = readWavChunk(request.audio.data, MOCK_TEXT_CHUNK);
        if (marker) {
          try {
            const parsed = JSON.parse(new TextDecoder().decode(marker)) as {
              text?: string;
              language?: string;
            };
            if (parsed.text) text = parsed.text;
            if (parsed.language) language = parsed.language;
          } catch {
            // keep the canned question
          }
        }
      }
      const durationMs = request.audio.durationMs || estimateTimings(text).durationMs;
      const { words } = estimateTimings(text, { totalMs: durationMs });
      return {
        text,
        language,
        words: words.map((w) => ({ ...w, confidence: text === CANNED_QUESTION ? 0.5 : 0.99 })),
        durationMs,
      };
    },
  };
}
