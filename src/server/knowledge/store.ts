import { randomUUID } from "node:crypto";
import { Prisma } from "../../generated/prisma/client.ts";
import { ai } from "../ai/registry.ts";
import type { CallOptions } from "../ai/types.ts";
import { db, type Tx } from "../db.ts";

// Course passages and their vectors (pgvector, cosine distance `<=>`). Prisma
// can't write `vector` columns, hence the raw SQL. Vectors are compared only
// within one embedding model (model + dimensions columns).

export type Excerpt = { docId: string; title: string; text: string; score: number };

function vectorLiteral(v: number[]): string {
  if (!v.every(Number.isFinite)) throw new Error("Vecteur invalide (valeur non finie).");
  return `[${v.join(",")}]`;
}

export async function replaceChunks(
  tx: Tx,
  doc: { id: string; teacherId: string },
  chunks: string[],
  embeddings: { vectors: number[][]; model: string; dimensions: number },
): Promise<void> {
  await tx.knowledgeChunk.deleteMany({ where: { docId: doc.id } });
  for (let start = 0; start < chunks.length; start += 100) {
    const rows = chunks.slice(start, start + 100).map(
      (text, i) =>
        Prisma.sql`(${randomUUID()}, ${doc.id}, ${doc.teacherId}, ${start + i}, ${text}, ${embeddings.model}, ${embeddings.dimensions}, ${vectorLiteral(embeddings.vectors[start + i])}::vector)`,
    );
    await tx.$executeRaw`
      INSERT INTO knowledge_chunks (id, "docId", "teacherId", position, text, model, dimensions, embedding)
      VALUES ${Prisma.join(rows)}`;
  }
}

/**
 * Best course passages for a question, among the teacher's indexed materials
 * embedded with the configured model. Passages below `minScore` are dropped.
 */
export async function searchCourse(
  teacherId: string,
  question: string,
  options: CallOptions & { limit?: number; minScore?: number } = {},
): Promise<Excerpt[]> {
  const limit = options.limit ?? 4;
  const minScore = options.minScore ?? 0.15;
  const available = await db.knowledgeChunk.count({ where: { teacherId, doc: { status: "READY" } } });
  if (!available || !question.trim()) return [];

  const { vectors, model, dimensions } = await ai().embeddings.embed(
    { texts: [question], purpose: "query" },
    { signal: options.signal },
  );
  const q = vectorLiteral(vectors[0]);
  const rows = await db.$queryRaw<{ docId: string; title: string; text: string; score: number }[]>`
    SELECT c."docId", d.title, c.text, 1 - (c.embedding <=> ${q}::vector) AS score
    FROM knowledge_chunks c
    JOIN knowledge_docs d ON d.id = c."docId"
    WHERE c."teacherId" = ${teacherId}
      AND c.model = ${model}
      AND c.dimensions = ${dimensions}
      AND c.embedding IS NOT NULL
      AND d.status = 'READY'
    ORDER BY c.embedding <=> ${q}::vector
    LIMIT ${limit}`;
  return rows
    .map((r) => ({ docId: r.docId, title: r.title, text: r.text, score: Number(r.score) }))
    .filter((r) => r.score >= minScore);
}
