import { mkdir, mkdtemp, rm } from "node:fs/promises";
import path from "node:path";
import type { GenerationJob, Teacher } from "../../generated/prisma/client.ts";
import { CONSENT_SCOPE_LABELS } from "../../lib/teacher-schema.ts";
import { providerInfo } from "../ai/registry.ts";
import { AiError } from "../ai/types.ts";
import { db, type Tx } from "../db.ts";
import { tempDir } from "../storage/blob-store.ts";
import { activeConsent, lockTeacher } from "../teachers/access.ts";
import { settleRun } from "./settle.ts";
import { JOB_SETTINGS } from "./queue.ts";
import { STEPS } from "./steps.ts";
import { JobError, RetryLater, type JobOutcome, type RunOptions, type StepResult } from "./types.ts";

export { JobError, RetryLater, type JobOutcome } from "./types.ts";

// Runs one GenerationJob: claims it, re-checks consent, calls the step (which
// calls the configured AI adapter), then writes the result in a transaction
// that checks again that the job is still wanted. Retryable failures are
// handed back to pg-boss (it schedules the next attempt); others end the job.

async function consentProblem(job: GenerationJob, teacher: Teacher, tx: Tx): Promise<string | null> {
  if (teacher.status === "CONSENT_WITHDRAWN") return "Le consentement a été retiré.";
  if (teacher.kind !== "REAL") return null;
  const consent = await activeConsent(teacher.id, tx);
  if (!consent) return "Aucun consentement actif : traitement refusé.";
  const missing = STEPS[job.type].scopes(job).filter((s) => !consent.scopes.includes(s));
  if (missing.length) {
    return `Le consentement signé ne couvre pas : ${missing.map((s) => CONSENT_SCOPE_LABELS[s].label).join(", ")}.`;
  }
  return null;
}

function messageOf(error: unknown): string {
  if (error instanceof AiError || error instanceof JobError) return error.message;
  return "Erreur interne du traitement (détails dans le journal du worker).";
}

function isRetryable(error: unknown): boolean {
  if (error instanceof AiError || error instanceof JobError) return error.retryable;
  return true; // database hiccup, disk full… worth another try
}

type Claim =
  | { kind: "claimed"; job: GenerationJob; teacher: Teacher }
  | { kind: "done"; outcome: JobOutcome; runId: string | null };

async function claim(id: string): Promise<Claim> {
  return db.$transaction(async (tx) => {
    const found = await tx.generationJob.findUnique({ where: { id }, select: { teacherId: true } });
    if (!found) return { kind: "done", outcome: "skipped", runId: null };
    await lockTeacher(tx, found.teacherId);
    const job = await tx.generationJob.findUniqueOrThrow({ where: { id } });
    if (job.status !== "QUEUED" && job.status !== "RUNNING") {
      return { kind: "done", outcome: "skipped", runId: job.runId };
    }
    const teacher = await tx.teacher.findUniqueOrThrow({ where: { id: job.teacherId } });
    const fail = async (error: string) => {
      await tx.generationJob.update({
        where: { id },
        data: { status: "FAILED", error, finishedAt: new Date(), progress: 0 },
      });
      return { kind: "done" as const, outcome: "failed" as const, runId: job.runId };
    };

    const problem = await consentProblem(job, teacher, tx);
    if (problem) return fail(problem);
    // A worker that died mid-job makes the queue hand the job out again.
    if (job.attempts >= job.maxAttempts) {
      return fail("Traitement interrompu trop de fois (délai dépassé ou worker arrêté).");
    }
    let info;
    try {
      info = providerInfo(JOB_SETTINGS[job.type].port);
    } catch (error) {
      return fail(messageOf(error));
    }
    const claimed = await tx.generationJob.update({
      where: { id },
      data: {
        status: "RUNNING",
        attempts: { increment: 1 },
        progress: 5,
        error: null,
        startedAt: job.startedAt ?? new Date(),
        provider: info.provider,
        providerVersion: info.version,
      },
    });
    return { kind: "claimed", job: claimed, teacher };
  });
}

/** Aborts the step as soon as the job is cancelled or consent withdrawn. */
function watch(job: GenerationJob, controller: AbortController, intervalMs: number): () => void {
  const timer = setInterval(() => {
    void db.generationJob
      .findUnique({ where: { id: job.id }, select: { status: true, teacher: { select: { status: true } } } })
      .then((row) => {
        if (!row || row.status !== "RUNNING" || row.teacher.status === "CONSENT_WITHDRAWN") {
          controller.abort(new AiError("aborted", "Traitement annulé."));
        }
      })
      .catch(() => undefined);
  }, intervalMs);
  timer.unref?.();
  return () => clearInterval(timer);
}

/** Writes the step's result if the job is still running and consent still holds. */
async function commit(job: GenerationJob, result: StepResult) {
  return db.$transaction(
    async (tx) => {
      await lockTeacher(tx, job.teacherId);
      const current = await tx.generationJob.findUnique({ where: { id: job.id } });
      if (current?.status !== "RUNNING") return null;
      const teacher = await tx.teacher.findUniqueOrThrow({ where: { id: job.teacherId } });
      if (await consentProblem(current, teacher, tx)) return null;
      const { output, after } = await result.commit(tx);
      await tx.generationJob.update({
        where: { id: job.id },
        data: { status: "SUCCEEDED", progress: 100, output, error: null, finishedAt: new Date() },
      });
      return { after };
    },
    { timeout: 60_000 },
  );
}

async function failed(job: GenerationJob, error: unknown): Promise<JobOutcome> {
  const message = messageOf(error);
  if (!(error instanceof AiError) && !(error instanceof JobError)) {
    console.error(`[job ${job.id}] ${job.type}`, error);
  }
  const current = await db.generationJob.findUnique({ where: { id: job.id } });
  if (!current || current.status !== "RUNNING") return "cancelled";

  if (isRetryable(error) && current.attempts < current.maxAttempts) {
    await db.generationJob.update({
      where: { id: job.id },
      data: {
        status: "QUEUED",
        progress: 0,
        error: `Essai ${current.attempts}/${current.maxAttempts} échoué : ${message} Nouvel essai automatique.`,
      },
    });
    throw new RetryLater(message, error);
  }

  await db.generationJob.update({
    where: { id: job.id },
    data: { status: "FAILED", error: message, finishedAt: new Date() },
  });
  await STEPS[job.type].onFailure?.(job, message)?.catch((e: unknown) => console.error(e));
  return "failed";
}

/**
 * Runs a job once. Resolves with the outcome, or rejects with RetryLater when
 * the queue should try again later.
 */
export async function runGenerationJob(id: string, options: RunOptions = {}): Promise<JobOutcome> {
  const claimed = await claim(id);
  if (claimed.kind === "done") {
    if (claimed.outcome === "failed") await settleRun(claimed.runId);
    return claimed.outcome;
  }
  const { job, teacher } = claimed;
  const step = STEPS[job.type];

  const controller = new AbortController();
  const signal = options.signal ? AbortSignal.any([options.signal, controller.signal]) : controller.signal;
  const stopWatching = watch(job, controller, options.watchIntervalMs ?? 2000);
  await mkdir(tempDir(), { recursive: true });
  const workDir = await mkdtemp(path.join(tempDir(), "job-"));

  let outcome: JobOutcome;
  let result: StepResult | undefined;
  try {
    result = await step.run({
      job,
      teacher,
      signal,
      workDir,
      progress: async (percent) => {
        await db.generationJob.updateMany({
          where: { id: job.id, status: "RUNNING" },
          data: { progress: Math.max(5, Math.min(99, Math.round(percent))) },
        });
      },
    });
    const done = await commit(job, result);
    if (!done) {
      const thrownAway = result;
      result = undefined;
      await thrownAway.discard?.()?.catch((e: unknown) => console.error(`[job ${job.id}] rejet`, e));
      outcome = "cancelled";
    } else {
      outcome = "succeeded";
      if (done.after) await done.after().catch((e: unknown) => console.error(`[job ${job.id}] nettoyage`, e));
    }
  } catch (error) {
    if (result) await result.discard?.()?.catch((e: unknown) => console.error(e));
    if (controller.signal.aborted) {
      outcome = "cancelled";
    } else if (options.signal?.aborted) {
      // The queue gave up on this attempt (expired, worker stopping): let it retry.
      await db.generationJob.updateMany({
        where: { id: job.id, status: "RUNNING" },
        data: { status: "QUEUED", progress: 0, error: "Traitement interrompu : il sera repris." },
      });
      throw new RetryLater("interrompu", error);
    } else {
      outcome = await failed(job, error);
    }
  } finally {
    stopWatching();
    await rm(workDir, { recursive: true, force: true });
  }
  await settleRun(job.runId);
  return outcome;
}
