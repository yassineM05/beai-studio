import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { JobType, Prisma } from "../../generated/prisma/client.ts";
import { REQUIRED_FOR_HISTORICAL, REQUIRED_FOR_REAL } from "../../lib/upload-rules.ts";
import { audit, type RequestMeta } from "../audit.ts";
import type { SessionUser } from "../auth/permissions.ts";
import { db } from "../db.ts";
import { badRequest, conflict } from "../errors.ts";
import { dispatchJobs } from "../jobs/queue.ts";
import { activeConsent, loadManagedTeacher, lockTeacher } from "./access.ts";
import { effectiveUploadRules } from "./files.ts";

export type GenerationProblem = { code: string; message: string };

/**
 * Historical figures: the admin either has the LLM draft the manners from the
 * biography and sources ("generate"), or writes them in the manner editor
 * ("manual", no manner job). Real teachers' manners are always extracted.
 */
export const generationOptionsSchema = z
  .object({ manners: z.enum(["generate", "manual"]).default("generate") })
  .default({ manners: "generate" });

export type GenerationOptions = z.input<typeof generationOptionsSchema>;

/**
 * Lists what blocks generation. Checked again inside the transaction that
 * creates the jobs, under the teacher row lock.
 */
async function generationProblems(
  teacher: { id: string; kind: "REAL" | "HISTORICAL"; status: string; bio: string | null; sources: string | null },
  manners: "generate" | "manual",
  client: Prisma.TransactionClient | typeof db,
): Promise<GenerationProblem[]> {
  const problems: GenerationProblem[] = [];
  if (teacher.kind === "HISTORICAL" && manners === "generate" && !teacher.bio && !teacher.sources) {
    problems.push({
      code: "biography_required",
      message: "Ajoutez une présentation ou des sources biographiques : les manières en sont tirées.",
    });
  }
  if (teacher.status === "PUBLISHED") {
    problems.push({
      code: "published",
      message: "L'avatar est publié : dépubliez-le avant de relancer la génération.",
    });
  }
  if (teacher.status === "CONSENT_WITHDRAWN") {
    problems.push({ code: "consent_withdrawn", message: "Le consentement a été retiré." });
  } else if (teacher.kind === "REAL" && !(await activeConsent(teacher.id, client))) {
    problems.push({
      code: "consent_required",
      message: "Aucun consentement signé et actif n'est enregistré.",
    });
  }
  const present = new Set(
    (
      await client.storedFile.findMany({
        where: { teacherId: teacher.id },
        select: { kind: true },
      })
    ).map((f) => f.kind as string),
  );
  const rules = effectiveUploadRules();
  for (const kind of teacher.kind === "REAL" ? REQUIRED_FOR_REAL : REQUIRED_FOR_HISTORICAL) {
    if (!present.has(kind)) {
      problems.push({ code: "missing_file", message: `Fichier manquant : ${rules[kind].label}.` });
    }
  }
  return problems;
}

/**
 * Queues the AI pipeline for a teacher. Jobs only carry file ids, never data;
 * the worker decrypts what it needs and re-checks consent before each step.
 * The jobs of one request share a runId: when they are all finished, the
 * teacher moves to REVIEW (or FAILED) — see jobs/settle.ts.
 */
export async function requestGeneration(
  actor: SessionUser,
  teacherId: string,
  request?: RequestMeta,
  options?: GenerationOptions,
) {
  const teacher = await loadManagedTeacher(actor, teacherId);
  const { manners } = generationOptionsSchema.parse(options);
  if (teacher.kind === "REAL" && manners === "manual") {
    throw badRequest("not_applicable", "Les manières d'un professeur réel sont extraites de sa vidéo et de sa voix.");
  }

  const refuse = async (problems: GenerationProblem[]) => {
    await audit({
      actor,
      action: "generation.refused",
      targetType: "teacher",
      targetId: teacher.id,
      schoolId: teacher.schoolId,
      metadata: { teacherId: teacher.id, problems },
      request,
    });
    return conflict(
      "generation_refused",
      `Génération impossible : ${problems.map((p) => p.message).join(" ")}`,
      problems,
    );
  };

  const early = await generationProblems(teacher, manners, db);
  const runId = randomUUID();
  if (early.length) throw await refuse(early);

  const result = await db.$transaction(async (tx) => {
    await lockTeacher(tx, teacher.id);
    const fresh = await tx.teacher.findUniqueOrThrow({ where: { id: teacher.id } });
    const problems = await generationProblems(fresh, manners, tx);
    if (problems.length) return { problems };
    const running = await tx.generationJob.count({
      where: { teacherId: teacher.id, status: { in: ["QUEUED", "RUNNING"] } },
    });
    if (running) {
      throw conflict("generation_running", "Une génération est déjà en cours pour ce professeur.");
    }

    const files = await tx.storedFile.findMany({
      where: { teacherId: teacher.id },
      select: { id: true, kind: true },
    });
    const fileOf = (kind: string) => files.find((f) => f.kind === kind)?.id ?? null;
    const docs = await tx.knowledgeDoc.findMany({
      where: { teacherId: teacher.id },
      select: { id: true, fileId: true },
    });

    const jobs: { type: JobType; input: Prisma.InputJsonValue }[] = [];
    if (teacher.kind === "REAL") {
      jobs.push({
        type: "AVATAR_GENERATION",
        input: { facePhotoId: fileOf("FACE_PHOTO"), bodyPhotoId: fileOf("BODY_PHOTO") },
      });
      jobs.push({ type: "VOICE_CLONING", input: { voiceSampleId: fileOf("VOICE_SAMPLE") } });
      jobs.push({
        type: "MANNER_EXTRACTION",
        input: {
          mode: "extract",
          teachingVideoId: fileOf("TEACHING_VIDEO"),
          voiceSampleId: fileOf("VOICE_SAMPLE"),
        },
      });
    } else {
      jobs.push({
        type: "AVATAR_GENERATION",
        input: { referencePortraitId: fileOf("REFERENCE_PORTRAIT") },
      });
      if (manners === "generate") jobs.push({ type: "MANNER_EXTRACTION", input: { mode: "generate" } });
    }
    for (const doc of docs) {
      jobs.push({ type: "KNOWLEDGE_INDEXING", input: { knowledgeDocId: doc.id, fileId: doc.fileId } });
    }

    const created = [];
    for (const job of jobs) {
      created.push(
        await tx.generationJob.create({
          data: {
            teacherId: teacher.id,
            type: job.type,
            input: job.input,
            requestedById: actor.id,
            runId,
            queueJobId: randomUUID(),
          },
        }),
      );
    }
    await tx.teacher.update({ where: { id: teacher.id }, data: { status: "GENERATING" } });
    await audit(
      {
        actor,
        action: "generation.requested",
        targetType: "teacher",
        targetId: teacher.id,
        schoolId: teacher.schoolId,
        metadata: { teacherId: teacher.id, runId, manners, jobs: created.map((j) => ({ id: j.id, type: j.type })) },
        request,
      },
      tx,
    );
    return { jobs: created };
  });

  if ("problems" in result) throw await refuse(result.problems ?? []);
  await dispatchJobs(result.jobs);
  return result.jobs;
}
