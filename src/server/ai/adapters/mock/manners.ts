import { stat } from "node:fs/promises";
import { DEFAULT_MANNER_PROFILE, type MannerProfile } from "../../../../lib/ai/manner-profile.ts";
import type {
  DescribeMannersRequest,
  ExtractMannersRequest,
  MannerExtraction,
  MannerExtractor,
} from "../../ports/index.ts";
import { AiError, sleep, throwIfAborted, type CallOptions } from "../../types.ts";
import { fold, hash32, mockInfo, seededRandom } from "./util.ts";

// Demonstration MannerExtractor: a realistic profile around the default one,
// varied deterministically so each teacher gets a slightly different draft.
// It analyzes nothing: the admin is told to review it.

const CATCHPHRASES = [
  "Vous me suivez ?",
  "Prenons un exemple concret.",
  "Allez, on y va.",
  "C'est la clé de tout.",
  "Attention, piège classique !",
  "On reprend calmement.",
  "Qu'est-ce qu'on cherche, au fond ?",
];

const round = (x: number, step = 1) => Math.round(x / step) * step;
const within = (x: number, min: number, max: number) => Math.min(max, Math.max(min, x));

function varied(seed: number): MannerProfile {
  const r = seededRandom(seed);
  const jitter = (base: number, spread: number, min: number, max: number, step = 1) =>
    within(round(base + (r() * 2 - 1) * spread, step), min, max);
  const d = structuredClone(DEFAULT_MANNER_PROFILE);
  d.audio.speechRateWpm = jitter(d.audio.speechRateWpm, 20, 80, 220);
  d.audio.pauses.perMinute = jitter(d.audio.pauses.perMinute, 4, 0, 40);
  d.audio.pitch.meanHz = jitter(d.audio.pitch.meanHz, 50, 60, 400);
  d.audio.energy = jitter(d.audio.energy, 2, 0, 10);
  d.face.blink.perMinute = jitter(d.face.blink.perMinute, 5, 2, 40);
  d.face.eyebrowRaisesPerMinute = jitter(d.face.eyebrowRaisesPerMinute, 3, 0, 30);
  d.body.gesturesPerMinute = jitter(d.body.gesturesPerMinute, 5, 0, 40);
  d.body.amplitude.max = jitter(d.body.amplitude.max, 0.2, 0.3, 1, 0.05);
  d.body.amplitude.min = within(round(d.body.amplitude.max - 0.4, 0.05), 0, d.body.amplitude.max);
  d.body.dominantHand = r() < 0.12 ? "left" : "right";
  const first = Math.floor(r() * CATCHPHRASES.length);
  d.verbal.catchphrases = [CATCHPHRASES[first], CATCHPHRASES[(first + 3) % CATCHPHRASES.length]];
  for (const k of ["energy", "enthusiasm", "patience", "strictness", "warmth"] as const) {
    d.emotion[k] = jitter(d.emotion[k], 2, 0, 10);
  }
  return d;
}

async function sizeOf(path: string | undefined): Promise<number> {
  if (!path) return 0;
  try {
    return (await stat(path)).size;
  } catch (error) {
    throw new AiError("invalid_input", "Fichier source introuvable.", { cause: error });
  }
}

export function createMockMannerExtractor(config: { delayMs: number }): MannerExtractor {
  return {
    info: () => mockInfo(["from_media", "from_description", "fr"]),

    async extractFromMedia(
      request: ExtractMannersRequest,
      options?: CallOptions,
    ): Promise<MannerExtraction> {
      throwIfAborted(options?.signal);
      if (!request.video && !request.voice) {
        throw new AiError("invalid_input", "Il faut au moins la vidéo ou l'échantillon de voix.");
      }
      const seed =
        hash32(request.displayName) ^
        (await sizeOf(request.video?.path)) ^
        (await sizeOf(request.voice?.path));
      await sleep(config.delayMs, options?.signal);
      const fromVideo = request.video ? 0.5 : 0;
      return {
        profile: varied(seed),
        confidence: {
          audio: request.voice || request.video ? 0.5 : 0,
          face: fromVideo,
          body: fromVideo,
          verbal: fromVideo,
          emotion: fromVideo || 0.2,
        },
        warnings: [
          "Profil simulé à partir de valeurs par défaut : relisez et corrigez-le avant publication.",
        ],
      };
    },

    async generateFromDescription(
      request: DescribeMannersRequest,
      options?: CallOptions,
    ): Promise<MannerExtraction> {
      throwIfAborted(options?.signal);
      if (!request.biography.trim()) throw new AiError("invalid_input", "Biographie vide.");
      await sleep(config.delayMs, options?.signal);
      const profile = varied(hash32(request.displayName));
      const text = fold(request.biography);
      // A few keyword cues so the draft reflects the description a little.
      if (/calme|patient|serein|pose/.test(text))
        Object.assign(profile.emotion, { patience: 9, energy: 4 });
      if (/passionn|enthousias|fougu|ardent/.test(text))
        Object.assign(profile.emotion, { enthusiasm: 9, energy: 8 });
      if (/sever|rigoureu|exigeant|strict/.test(text))
        Object.assign(profile.emotion, { strictness: 8, warmth: 4 });
      if (/humour|malicieu|espiegle|drole/.test(text)) profile.verbal.humor = 7;
      // Short sayings quoted in the sources become the figure's catchphrases.
      const sayings = [...request.biography.matchAll(/«\s*([^»\n]{3,60}?)\s*»/g)].map((m) => m[1].trim());
      if (sayings.length) profile.verbal.catchphrases = [...new Set(sayings)].slice(0, 3);
      profile.verbal.address = "vous";
      profile.body.movement = "moves_to_board";
      return {
        profile,
        confidence: { audio: 0.1, face: 0.1, body: 0.1, verbal: 0.3, emotion: 0.3 },
        warnings: [
          "Profil rédigé automatiquement (simulation) : vérifiez-le à partir des sources.",
        ],
      };
    },
  };
}
