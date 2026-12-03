import { randomUUID } from "node:crypto";
import { audit, type RequestMeta } from "../audit.ts";
import type { SessionUser } from "../auth/permissions.ts";
import { db } from "../db.ts";
import { conflict, notFound } from "../errors.ts";
import { loadManagedTeacher, lockTeacher } from "../teachers/access.ts";
import { cancelQueued, dispatchJobs, JOB_SETTINGS } from "./queue.ts";
import { settleRun } from "./settle.ts";

// Admin actions on single jobs: retry a failed one, cancel a pending one.

async function loadJob(actor: SessionUser, jobId: string) {
  const job = await db.generationJob.findUnique({ where: { id: jobId } });
  if (!job) throw notFound("Traitement introuvable.");
  const teacher = await loadManagedTeacher(actor, job.teacherId);
  return { job, teacher };
}

/** Puts a FAILED or CANCELLED job back in the queue with fresh attempts. */
export async function retryJob(actor: SessionUser, jobId: string, request?: RequestMeta) {
  const { job, teacher } = await loadJob(actor, jobId);
  const updated = await db.$transaction(async (tx) => {
    await lockTeacher(tx, teacher.id);
    const current = await tx.generationJob.findUniqueOrThrow({ where: { id: job.id } });
    const t = await tx.teacher.findUniqueOrThrow({ where: { id: teacher.id } });
    if (current.status !== "FAILED" && current.status !== "CANCELLED") {
      throw conflict("job_not_retryable", "Seul un traitement en échec ou annulé peut être relancé.");
    }
    if (t.status === "CONSENT_WITHDRAWN") {
      throw conflict("consent_withdrawn", "Le consentement a été retiré : aucun traitement n'est possible.");
    }
    const essential = JOB_SETTINGS[current.type].essential;
    if (essential && t.status === "PUBLISHED") {
      throw conflict("teacher_published", "Dépubliez l'avatar avant de relancer ce traitement.");
    }
    const row = await tx.generationJob.update({
      where: { id: current.id },
      data: {
        status: "QUEUED",
        attempts: 0,
        progress: 0,
        error: null,
        startedAt: null,
        finishedAt: null,
        queueJobId: randomUUID(),
        requestedById: current.requestedById ?? actor.id,
      },
    });
    if (essential && current.runId) {
      await tx.teacher.update({ where: { id: t.id }, data: { status: "GENERATING" } });
    }
    await audit(
      {
        actor,
        action: "job.retried",
        targetType: "job",
        targetId: current.id,
        schoolId: t.schoolId,
        metadata: { teacherId: t.id, type: current.type, previousStatus: current.status },
        request,
      },
      tx,
    );
    return row;
  });
  await dispatchJobs([updated]);
  return updated;
}

/** Cancels a QUEUED or RUNNING job; a running step notices within seconds and stops. */
export async function cancelJob(actor: SessionUser, jobId: string, request?: RequestMeta) {
  const { job, teacher } = await loadJob(actor, jobId);
  const updated = await db.$transaction(async (tx) => {
    await lockTeacher(tx, teacher.id);
    const current = await tx.generationJob.findUniqueOrThrow({ where: { id: job.id } });
    if (current.status !== "QUEUED" && current.status !== "RUNNING") {
      throw conflict("job_not_running", "Ce traitement est déjà terminé.");
    }
    const row = await tx.generationJob.update({
      where: { id: current.id },
      data: { status: "CANCELLED", finishedAt: new Date(), error: `Annulé par ${actor.name || "un administrateur"}.` },
    });
    await audit(
      {
        actor,
        action: "job.cancelled",
        targetType: "job",
        targetId: current.id,
        schoolId: teacher.schoolId,
        metadata: { teacherId: teacher.id, type: current.type, previousStatus: current.status },
        request,
      },
      tx,
    );
    return row;
  });
  await cancelQueued([updated]);
  await settleRun(updated.runId);
  return updated;
}
