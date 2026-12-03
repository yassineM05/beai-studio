import type { EmbedRequest, EmbeddingProvider, Embeddings } from "../../ports/index.ts";
import { AiError, throwIfAborted, type CallOptions } from "../../types.ts";
import { fold, hash32, mockInfo } from "./util.ts";

// Demonstration embeddings: feature hashing of words and character trigrams.
// Not semantic, but texts sharing vocabulary end up close, which makes
// retrieval behave like a keyword search. Deterministic, no model.

const DIMENSIONS = 256;
const MODEL = "mock-hashing-256";

const STOPWORDS = new Set(
  (
    "le la les un une des de du d l et ou a au aux en dans par pour sur avec sans que qui quoi " +
    "est sont etre ce cet cette ces se sa son ses il elle ils elles on nous vous je tu me te ne pas " +
    "plus y the a an of to in is are and or for on with what how why"
  ).split(" "),
);

function features(text: string): string[] {
  const words = fold(text)
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length > 1 && !STOPWORDS.has(w))
    .map((w) => (w.length > 4 ? w.replace(/(es|s|x)$/, "") : w));
  const grams: string[] = [];
  for (const w of words) {
    const padded = `_${w}_`;
    for (let i = 0; i + 3 <= padded.length; i++) grams.push(`#${padded.slice(i, i + 3)}`);
  }
  return [...words, ...grams];
}

export function hashEmbedding(text: string): number[] {
  const v = new Array<number>(DIMENSIONS).fill(0);
  for (const f of features(text)) {
    const h = hash32(f);
    const weight = f.startsWith("#") ? 0.3 : 1;
    v[h % DIMENSIONS] += (h & 0x80000000 ? -1 : 1) * weight;
  }
  const norm = Math.hypot(...v);
  return norm > 0 ? v.map((x) => x / norm) : v;
}

export function createMockEmbeddings(): EmbeddingProvider {
  return {
    info: () => ({
      ...mockInfo(["fr", "en"], { model: MODEL }),
      dimensions: DIMENSIONS,
      maxBatchSize: 128,
    }),
    async embed(request: EmbedRequest, options?: CallOptions): Promise<Embeddings> {
      throwIfAborted(options?.signal);
      if (request.texts.some((t) => !t.trim()))
        throw new AiError("invalid_input", "Texte vide à vectoriser.");
      return { vectors: request.texts.map(hashEmbedding), dimensions: DIMENSIONS, model: MODEL };
    },
  };
}
