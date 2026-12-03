import type { TeacherStatus } from "../../generated/prisma/client.ts";
import { deName } from "../../lib/format.ts";
import { JOB_TYPE } from "../../lib/labels.ts";
import { audit } from "../audit.ts";
import { db } from "../db.ts";
import { emailNotice, notify, type NewNotification } from "../notifications.ts";
import { lockTeacher } from "../teachers/access.ts";
import { JOB_SETTINGS } from "./queue.ts";

/**
 * Called each time a job of a run finishes. When the whole run is finished,
 * moves the teacher out of GENERATING — REVIEW when every essential job
 * succeeded, FAILED when one failed, DRAFT when one was cancelled — and tells
 * the admin who requested it. Serialized by the teacher row lock, so it runs
 * once per run even when the last jobs finish together.
 */
export async function settleRun(runId: string | null | undefined): Promise<TeacherStatus | null> {
  if (!runId) return null;
  const outcome = await db.$transaction(async (tx) => {
    const first = await tx.generationJob.findFirst({
      where: { runId },
      select: { teacherId: true },
    });
    if (!first) return null;
    await lockTeacher(tx, first.teacherId);
    const jobs = await tx.generationJob.findMany({
      where: { runId },
      orderBy: { createdAt: "asc" },
    });
    if (jobs.some((j) => j.status === "QUEUED" || j.status === "RUNNING")) return null;
    const teacher = await tx.teacher.findUnique({ where: { id: first.teacherId } });
    if (!teacher || teacher.status !== "GENERATING") return null;

    const essential = jobs.filter((j) => JOB_SETTINGS[j.type].essential);
    const failed = essential.filter((j) => j.status === "FAILED");
    const cancelled = essential.filter((j) => j.status === "CANCELLED");
    const docFailures = jobs.filter(
      (j) => !JOB_SETTINGS[j.type].essential && j.status === "FAILED",
    );
    const status: TeacherStatus = failed.length ? "FAILED" : cancelled.length ? "DRAFT" : "REVIEW";
    await tx.teacher.update({ where: { id: teacher.id }, data: { status } });

    const action =
      status === "REVIEW"
        ? "generation.completed"
        : status === "FAILED"
          ? "generation.failed"
          : "generation.cancelled";
    await audit(
      {
        actor: null,
        action,
        targetType: "teacher",
        targetId: teacher.id,
        schoolId: teacher.schoolId,
        metadata: {
          teacherId: teacher.id,
          runId,
          jobs: jobs.map((j) => ({
            id: j.id,
            type: j.type,
            status: j.status,
            attempts: j.attempts,
          })),
        },
      },
      tx,
    );

    const requester = jobs.find((j) => j.requestedById)?.requestedById;
    if (!requester) return { status, notice: null };
    const name = `${teacher.honorific ? `${teacher.honorific} ` : ""}${teacher.displayName}`;
    const href = `/admin/professeurs/${teacher.id}`;
    const docNote = docFailures.length
      ? ` ${docFailures.length} support(s) de cours n'ont pas pu être indexés : l'avatar ne s'en servira pas.`
      : "";
    let notice: NewNotification;
    if (status === "REVIEW") {
      notice = {
        userId: requester,
        kind: "generation.ready",
        tone: docFailures.length ? "warning" : "success",
        title: `L'avatar ${deName(name)} est prêt à être relu`,
        body: `${
          teacher.kind === "REAL"
            ? "Avatar, voix et manières sont générés. Relisez et validez le profil de manières"
            : jobs.some((j) => j.type === "MANNER_EXTRACTION")
              ? "Avatar et manières sont générés. Relisez et validez le profil de manières, vérifiez la voix choisie"
              : "L'avatar est généré. Rédigez et validez le profil de manières, vérifiez la voix choisie"
        }, puis publiez.${docNote}`,
        href,
      };
    } else if (status === "FAILED") {
      notice = {
        userId: requester,
        kind: "generation.failed",
        tone: "danger",
        title: `Échec de la génération : ${name}`,
        body: failed
          .map((j) => `${JOB_TYPE[j.type] ?? j.type} — ${j.error ?? "erreur inconnue"}`)
          .join("\n"),
        href,
      };
    } else {
      notice = {
        userId: requester,
        kind: "generation.cancelled",
        tone: "neutral",
        title: `Génération annulée : ${name}`,
        body: "Un traitement indispensable a été annulé. Relancez la génération quand vous êtes prêt.",
        href,
      };
    }
    await notify(notice, tx);
    return { status, notice };
  });
  if (outcome?.notice) await emailNotice(outcome.notice);
  return outcome?.status ?? null;
}
