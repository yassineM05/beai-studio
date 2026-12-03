import { randomUUID } from "node:crypto";
import type { PgBoss } from "pg-boss";
import { assertAiConfig } from "../ai/registry.ts";
import { db } from "../db.ts";
import { runGenerationJob } from "./runner.ts";
import { settleRun } from "./settle.ts";
import { createBoss, JOB_SETTINGS, JOB_TYPES, sendOptions, type QueueMessage } from "./queue.ts";

// The worker process: one pg-boss subscription per job type, plus a
// reconciler that repairs what the web app could not do (queue down when a
// job was requested) or what a crash left behind.

export type WorkerHandle = { boss: PgBoss; reconcile(): Promise<number>; stop(): Promise<void> };

export type WorkerOptions = {
  schema?: string;
  reconcileIntervalMs?: number;
  pollingIntervalSeconds?: number;
  watchIntervalMs?: number;
};

/**
 * Sends QUEUED rows that never reached the queue, and fails rows whose queue
 * job is over (gave up after repeated expirations) while the row still says
 * QUEUED or RUNNING. Returns the number of rows repaired.
 */
export async function reconcileJobs(boss: PgBoss, olderThanMs = 15_000): Promise<number> {
  const stale = await db.generationJob.findMany({
    where: { status: { in: ["QUEUED", "RUNNING"] }, updatedAt: { lt: new Date(Date.now() - olderThanMs) } },
    orderBy: { createdAt: "asc" },
    take: 200,
  });
  let repaired = 0;
  for (const row of stale) {
    const queue = JOB_SETTINGS[row.type].queue;
    let queueJobId = row.queueJobId;
    if (!queueJobId) {
      queueJobId = randomUUID();
      await db.generationJob.update({ where: { id: row.id }, data: { queueJobId } });
    }
    const queued = await boss.getJobById(queue, queueJobId);
    if (!queued) {
      await boss.send(queue, { generationJobId: row.id } satisfies QueueMessage, sendOptions({ ...row, queueJobId }));
      repaired++;
    } else if (queued.state === "completed" || queued.state === "failed" || queued.state === "cancelled") {
      const changed = await db.generationJob.updateMany({
        where: { id: row.id, status: { in: ["QUEUED", "RUNNING"] }, queueJobId },
        data: {
          status: "FAILED",
          finishedAt: new Date(),
          error: "Traitement interrompu (délai dépassé ou worker arrêté). Relancez-le.",
        },
      });
      if (changed.count) {
        repaired++;
        await settleRun(row.runId);
      }
    }
  }
  return repaired;
}

export async function startWorker(options: WorkerOptions = {}): Promise<WorkerHandle> {
  assertAiConfig();
  const boss = await createBoss("worker", options.schema);
  for (const type of JOB_TYPES) {
    const settings = JOB_SETTINGS[type];
    await boss.work<QueueMessage>(
      settings.queue,
      {
        localConcurrency: settings.concurrency,
        pollingIntervalSeconds: options.pollingIntervalSeconds ?? 2,
      },
      async (jobs) => {
        for (const job of jobs) {
          await runGenerationJob(job.data.generationJobId, {
            signal: job.signal,
            watchIntervalMs: options.watchIntervalMs,
          });
        }
      },
    );
  }

  const reconcile = () =>
    reconcileJobs(boss).catch((error: unknown) => {
      console.error("[worker] réconciliation impossible", error);
      return 0;
    });
  await reconcile();
  const timer = setInterval(() => void reconcile(), options.reconcileIntervalMs ?? 30_000);
  timer.unref?.();

  return {
    boss,
    reconcile,
    async stop() {
      clearInterval(timer);
      await boss.stop({ graceful: true, timeout: 30_000 });
    },
  };
}
