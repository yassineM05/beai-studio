import type { CallOptions, ProviderInfo } from "../types.ts";

/**
 * EmbeddingProvider — texts → vectors, for retrieval in course materials (RAG).
 *
 * Contract: one vector per text, all of length `dimensions` (constant for the
 * adapter), finite numbers, deterministic for the same input. Similar texts
 * must score higher (cosine) than unrelated ones.
 * Changing provider or model changes the vector space: course materials must
 * then be re-indexed (the stored vectors record `model`).
 */
export type EmbedRequest = {
  texts: string[];
  /** Some models embed queries and documents differently. */
  purpose: "query" | "document";
};

export type Embeddings = {
  vectors: number[][];
  dimensions: number;
  model: string;
};

export interface EmbeddingProvider {
  info(): ProviderInfo & { dimensions: number; maxBatchSize: number };
  embed(request: EmbedRequest, options?: CallOptions): Promise<Embeddings>;
}
