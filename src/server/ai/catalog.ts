import { z } from "zod";
import { createMockAvatarGenerator } from "./adapters/mock/avatar.ts";
import { createMockEmbeddings } from "./adapters/mock/embeddings.ts";
import { createMockMannerExtractor } from "./adapters/mock/manners.ts";
import { createMockContentGuard, createMockWatermarker } from "./adapters/mock/safety.ts";
import { createMockTutor } from "./adapters/mock/tutor.ts";
import {
  createMockLipSync,
  createMockSpeechToText,
  createMockVoiceCloner,
  createMockVoiceProvider,
} from "./adapters/mock/voice.ts";
import type { PortMap } from "./ports/index.ts";
import type { PortName } from "./types.ts";

// The list of every adapter, per port. Adding a real model = writing its
// adapter file and adding one entry here (see docs/BRANCHER_UN_MODELE.md).

export type PortSpec = {
  /** Environment variable selecting the adapter. */
  env: string;
  label: string;
  description: string;
  /** Hard limit per call, enforced by the registry whatever the adapter does. */
  timeoutMs: number;
};

export const PORTS: Record<PortName, PortSpec> = {
  avatar: {
    env: "AVATAR_PROVIDER",
    label: "Avatar 3D",
    description:
      "Photos du visage et en pied → avatar GLB animable (squelette Mixamo, expressions ARKit, visèmes).",
    timeoutMs: 15 * 60_000,
  },
  voiceCloner: {
    env: "VOICE_CLONER_PROVIDER",
    label: "Clonage de voix",
    description:
      "Extrait de voix → identifiant de voix clonée ; suppression au retrait du consentement.",
    timeoutMs: 5 * 60_000,
  },
  voice: {
    env: "VOICE_PROVIDER",
    label: "Synthèse vocale",
    description: "Texte et prosodie → audio, avec les timings des mots, phonèmes et visèmes.",
    timeoutMs: 60_000,
  },
  lipSync: {
    env: "LIPSYNC_PROVIDER",
    label: "Synchronisation labiale (secours)",
    description: "Audio et texte → visèmes, quand la synthèse vocale ne les fournit pas.",
    timeoutMs: 60_000,
  },
  stt: {
    env: "STT_PROVIDER",
    label: "Reconnaissance vocale",
    description: "Question orale de l'élève → texte, avec le timing de chaque mot.",
    timeoutMs: 60_000,
  },
  manners: {
    env: "MANNER_PROVIDER",
    label: "Extraction des manières",
    description: "Vidéo et voix (ou biographie) → profil de manières à relire.",
    timeoutMs: 15 * 60_000,
  },
  tutor: {
    env: "TUTOR_LLM_PROVIDER",
    label: "Réponses (LLM)",
    description: "Question et contexte → réponse JSON structurée, envoyée segment par segment.",
    timeoutMs: 120_000,
  },
  embeddings: {
    env: "EMBEDDING_PROVIDER",
    label: "Recherche dans les supports",
    description: "Textes → vecteurs, pour retrouver les passages de cours utiles (RAG).",
    timeoutMs: 60_000,
  },
  guard: {
    env: "CONTENT_GUARD_PROVIDER",
    label: "Garde-fous pédagogiques",
    description: "Vérifie que questions et réponses restent dans le cadre du cours.",
    timeoutMs: 15_000,
  },
  watermark: {
    env: "AUDIO_WATERMARK_PROVIDER",
    label: "Filigrane audio IA",
    description: "Marque chaque voix synthétisée comme générée par une IA.",
    timeoutMs: 30_000,
  },
};

export type AdapterDefinition<P extends PortName = PortName> = {
  port: P;
  /** Value of the port's *_PROVIDER variable that selects this adapter. */
  name: string;
  description: string;
  simulated: boolean;
  /** Parses the environment variables the adapter needs (secrets, URLs, options). */
  config: z.ZodType;
  /** Overrides the port's time limit (e.g. a slow local model). */
  timeoutMs?: number;
  create(config: unknown): PortMap[P];
};

/** Typed helper: `create` receives the parsed config. */
export function defineAdapter<P extends PortName, C extends z.ZodType>(def: {
  port: P;
  name: string;
  description: string;
  simulated: boolean;
  config: C;
  timeoutMs?: number;
  create(config: z.output<C>): PortMap[P];
}): AdapterDefinition<P> {
  return def as unknown as AdapterDefinition<P>;
}

const NO_CONFIG = z.object({});
const ms = (fallback: number) => z.coerce.number().int().min(0).max(600_000).default(fallback);

/** Simulated processing time of the slow mock steps (avatar, cloning, manners). */
const MOCK_DELAY = z
  .object({ AI_MOCK_DELAY_MS: ms(0) })
  .transform((e) => ({ delayMs: e.AI_MOCK_DELAY_MS }));

const DEMO = "Démonstration, sans modèle.";

export const ADAPTERS: { [P in PortName]: AdapterDefinition<P>[] } = {
  avatar: [
    defineAdapter({
      port: "avatar",
      name: "mock",
      description: `${DEMO} Mannequin stylisé généré par programme.`,
      simulated: true,
      config: MOCK_DELAY,
      create: (c) => createMockAvatarGenerator(c),
    }),
  ],
  voiceCloner: [
    defineAdapter({
      port: "voiceCloner",
      name: "mock",
      description: `${DEMO} Identifiant de voix dérivé de l'échantillon.`,
      simulated: true,
      config: MOCK_DELAY,
      create: (c) => createMockVoiceCloner(c),
    }),
  ],
  voice: [
    defineAdapter({
      port: "voice",
      name: "mock",
      description: `${DEMO} Son de synthèse qui suit les visèmes estimés.`,
      simulated: true,
      config: NO_CONFIG,
      create: () => createMockVoiceProvider(),
    }),
  ],
  lipSync: [
    defineAdapter({
      port: "lipSync",
      name: "mock",
      description: `${DEMO} Visèmes estimés depuis le texte, calés sur la durée de l'audio.`,
      simulated: true,
      config: NO_CONFIG,
      create: () => createMockLipSync(),
    }),
  ],
  stt: [
    defineAdapter({
      port: "stt",
      name: "mock",
      description: `${DEMO} Relit le texte des voix de démonstration, sinon question type.`,
      simulated: true,
      config: NO_CONFIG,
      create: () => createMockSpeechToText(),
    }),
  ],
  manners: [
    defineAdapter({
      port: "manners",
      name: "mock",
      description: `${DEMO} Profil réaliste par défaut, légèrement varié.`,
      simulated: true,
      config: MOCK_DELAY,
      create: (c) => createMockMannerExtractor(c),
    }),
  ],
  tutor: [
    defineAdapter({
      port: "tutor",
      name: "mock",
      description: `${DEMO} Réponses écrites à l'avance, envoyées segment par segment.`,
      simulated: true,
      config: z
        .object({ TUTOR_MOCK_SEGMENT_DELAY_MS: ms(300) })
        .transform((e) => ({ segmentDelayMs: e.TUTOR_MOCK_SEGMENT_DELAY_MS })),
      create: (c) => createMockTutor(c),
    }),
  ],
  embeddings: [
    defineAdapter({
      port: "embeddings",
      name: "mock",
      description: `${DEMO} Hachage des mots : se comporte comme une recherche par mots-clés.`,
      simulated: true,
      config: NO_CONFIG,
      create: () => createMockEmbeddings(),
    }),
  ],
  guard: [
    defineAdapter({
      port: "guard",
      name: "mock",
      description: `${DEMO} Règles par mots-clés.`,
      simulated: true,
      config: NO_CONFIG,
      create: () => createMockContentGuard(),
    }),
  ],
  watermark: [
    defineAdapter({
      port: "watermark",
      name: "mock",
      description: `${DEMO} Mention dans les métadonnées du fichier, sans filigrane inaudible.`,
      simulated: true,
      config: NO_CONFIG,
      create: () => createMockWatermarker(),
    }),
  ],
};

export function adaptersOf<P extends PortName>(port: P): AdapterDefinition<P>[] {
  return ADAPTERS[port];
}
