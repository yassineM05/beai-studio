import { readFileSync } from "node:fs";
import { z } from "zod";
import { DEFAULT_MANNER_PROFILE } from "../src/lib/ai/manner-profile.ts";
import { tutorSegmentJsonSchema } from "../src/lib/ai/tutor-response.ts";
import { ADAPTERS, defineAdapter, type AdapterDefinition } from "../src/server/ai/catalog.ts";
import type { PortMap, TutorRequest } from "../src/server/ai/ports/index.ts";
import { registerAdapter } from "../src/server/ai/registry.ts";
import {
  AiError,
  type AudioData,
  type PortName,
  type ProviderInfo,
} from "../src/server/ai/types.ts";
import { parseWav } from "../src/server/ai/formats/wav.ts";
import { fixture } from "./helpers.ts";

/**
 * Catalog adapters the contract tests run on: every adapter whose settings
 * are present in the environment. A real adapter is tested as soon as its
 * variables are in .env.local; the others are listed as skipped.
 */
export function contractTargets(port: PortName): { name: string; configured: boolean }[] {
  return (ADAPTERS[port] as AdapterDefinition[]).map((d) => ({
    name: d.name,
    configured: d.config.safeParse(process.env).success,
  }));
}

export function info(name: string, extra: Partial<ProviderInfo> = {}): ProviderInfo {
  return { provider: name, version: "test-1", simulated: false, capabilities: [], ...extra };
}

/** Registers a test adapter (not simulated, no settings) and returns its name. */
export function registerTest<P extends PortName>(
  port: P,
  name: string,
  create: () => PortMap[P],
  timeoutMs?: number,
): string {
  registerAdapter(
    defineAdapter({
      port,
      name,
      description: "test",
      simulated: false,
      config: z.object({}),
      timeoutMs,
      create,
    }) as AdapterDefinition,
  );
  return name;
}

/** A VoiceCloner that records deletions, or fails them. */
export function spyCloner(name: string, options: { fail?: boolean } = {}) {
  const deleted: string[] = [];
  registerTest("voiceCloner", name, () => ({
    info: () => info(name),
    clone: async () => ({ voiceId: "x", warnings: [] }),
    deleteVoice: async (voiceId) => {
      if (options.fail) throw new AiError("unavailable", "fournisseur injoignable");
      deleted.push(voiceId);
    },
  }));
  return deleted;
}

export function audioFile(name: string): AudioData {
  const data = new Uint8Array(readFileSync(fixture(name)));
  return { data, mimeType: "audio/wav", durationMs: parseWav(data).durationMs };
}

export function tutorRequest(
  question: string,
  overrides: Partial<TutorRequest["context"]> = {},
): TutorRequest {
  return {
    promptVersion: "test-1",
    system: "Tu es l'avatar pédagogique de Mme Claire Martin, professeure de mathématiques.",
    history: [],
    question,
    context: {
      teacher: {
        kind: "REAL",
        displayName: "Claire Martin",
        honorific: "Mme",
        era: null,
        subjects: ["Mathématiques"],
        level: "Seconde",
        language: "fr",
      },
      manner: structuredClone(DEFAULT_MANNER_PROFILE),
      excerpts: [],
      ...overrides,
    },
    responseSchema: tutorSegmentJsonSchema(),
    maxSegments: 8,
  };
}

/** Collects a stream, or the error that ended it. */
export async function collect<T>(
  stream: AsyncIterable<T>,
): Promise<{ events: T[]; error: unknown }> {
  const events: T[] = [];
  try {
    for await (const event of stream) events.push(event);
    return { events, error: null };
  } catch (error) {
    return { events, error };
  }
}

/** Awaits a promise expected to fail with an AiError and returns it. */
export async function aiRejection(promise: Promise<unknown>): Promise<AiError> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof AiError) return error;
    throw error;
  }
  throw new Error("Une AiError était attendue");
}

export function cosine(a: number[], b: number[]): number {
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  return dot / (Math.sqrt(na) * Math.sqrt(nb) || 1);
}
