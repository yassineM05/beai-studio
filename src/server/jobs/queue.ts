import { PgBoss, type SendOptions } from "pg-boss";
import type { JobType } from "../../generated/prisma/client.ts";
import type { PortName } from "../ai/types.ts";

// The generation pipeline runs on pg-boss (queues stored in PostgreSQL, schema
// PGBOSS_SCHEMA, "pgboss" by default). GenerationJob rows stay the source of
// truth shown to admins; a pg-boss job only carries the row id and drives
// scheduling, retries and timeouts. The web app sends jobs, the worker process
// (`npm run worker`) runs them.

export const JOB_TYPES = [
  "AVATAR_GENERATION",
  "VOICE_CLONING",
  "MANNER_EXTRACTION",
  "KNOWLEDGE_INDEXING",
] as const satisfies readonly JobType[];

export type JobSettings = {
  queue: string;
  /** AI port the step calls; its adapter is recorded on the job. */
  port: PortName;
  /** pg-boss gives the job up (and retries it) after this long without finishing. */
  expireInSeconds: number;
  /** Jobs of this type one worker runs at the same time. */
  concurrency: number;
  /** A failure blocks the teacher (FAILED); indexing failures only warn. */
  essential: boolean;
};

export const JOB_SETTINGS: Record<JobType, JobSettings> = {
  AVATAR_GENERATION: {
    queue: "avatar-generation",
    port: "avatar",
    expireInSeconds: 20 * 60,
    concurrency: 1,
    essential: true,
  },
  VOICE_CLONING: {
    queue: "voice-cloning",
    port: "voiceCloner",
    expireInSeconds: 10 * 60,
    concurrency: 2,
    essential: true,
  },
  MANNER_EXTRACTION: {
    queue: "manner-extraction",
    port: "manners",
    expireInSeconds: 20 * 60,
    concurrency: 1,
    essential: true,
  },
  KNOWLEDGE_INDEXING: {
    queue: "knowledge-indexing",
    port: "embeddings",
    expireInSeconds: 15 * 60,
    concurrency: 2,
    essential: false,
  },
};

/** Automatic retries: 15 s, then 30 s, 60 s… capped at 5 min. */
export const RETRY = { retryDelay: 15, retryBackoff: true, retryDelayMax: 300 } as const;

export type QueueMessage = { generationJobId: string };

export function bossSchema(): string {
  return process.env.PGBOSS_SCHEMA?.trim() || "pgboss";
}

export const WORKER_INSTANCE_NAME = "beai-worker";

export async function createBoss(role: "web" | "worker", schema = bossSchema()): Promise<PgBoss> {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL manquant (voir .env.example)");
  const boss = new PgBoss({
    connectionString,
    schema,
    application_name: `beai-${role}`,
    max: role === "web" ? 3 : 6,
    // Maintenance (expiration, retention) and the instance registry are the worker's job.
    supervise: role === "worker",
    schedule: false,
    useListenNotify: role === "worker",
    registerInstance: role === "worker",
    instanceName: role === "worker" ? WORKER_INSTANCE_NAME : undefined,
  });
  boss.on("error", (error) => console.error(`[queue:${role}]`, error));
  await boss.start();
  for (const type of JOB_TYPES) {
    const s = JOB_SETTINGS[type];
    // Idempotent: an existing queue keeps its settings.
    await boss.createQueue(s.queue, {
      expireInSeconds: s.expireInSeconds,
      retryLimit: 2,
      ...RETRY,
      notify: true,
    });
  }
  return boss;
}

// ── Sending ──────────────────────────────────────────────────────────────────

export type DispatchItem = {
  id: string;
  type: JobType;
  queueJobId: string | null;
  maxAttempts: number;
};

export function sendOptions(item: DispatchItem): SendOptions {
  return {
    // The id is chosen with the row: sending twice is a no-op.
    id: item.queueJobId ?? undefined,
    retryLimit: Math.max(0, item.maxAttempts - 1),
    ...RETRY,
    expireInSeconds: JOB_SETTINGS[item.type].expireInSeconds,
  };
}

/** How jobs reach the queue. Tests swap it for an in-memory recorder. */
export interface Dispatcher {
  send(items: DispatchItem[]): Promise<void>;
  cancel(items: DispatchItem[]): Promise<void>;
  /** Live worker processes, or null when unknown. */
  workers(): Promise<WorkerInfo[] | null>;
}

export type WorkerInfo = { id: string; host: string; pid: number; startedAt: string; lastSeenAt: string };

const globalForBoss = globalThis as unknown as { __beaiWebBoss?: Promise<PgBoss> };

/** The web app's pg-boss client (no workers, no maintenance), started on first use. */
function webBoss(): Promise<PgBoss> {
  globalForBoss.__beaiWebBoss ??= createBoss("web").catch((error: unknown) => {
    globalForBoss.__beaiWebBoss = undefined;
    throw error;
  });
  return globalForBoss.__beaiWebBoss;
}

export function bossDispatcher(boss: () => Promise<PgBoss>): Dispatcher {
  return {
    async send(items) {
      const b = await boss();
      for (const item of items) {
        await b.send(JOB_SETTINGS[item.type].queue, { generationJobId: item.id } satisfies QueueMessage, sendOptions(item));
      }
    },
    async cancel(items) {
      const b = await boss();
      for (const item of items) {
        if (!item.queueJobId) continue;
        await b.cancel(JOB_SETTINGS[item.type].queue, item.queueJobId).catch(() => undefined);
      }
    },
    async workers() {
      const b = await boss();
      const instances = await b.getInstances();
      return instances
        .filter((i) => i.name === WORKER_INSTANCE_NAME && i.live)
        .map((i) => ({
          id: i.id,
          host: i.host,
          pid: i.pid,
          startedAt: new Date(i.startedOn).toISOString(),
          lastSeenAt: new Date(i.heartbeatOn).toISOString(),
        }));
    },
  };
}

let dispatcher: Dispatcher | undefined;

export function jobDispatcher(): Dispatcher {
  dispatcher ??= bossDispatcher(webBoss);
  return dispatcher;
}

/** Tests replace the queue; `undefined` restores pg-boss. */
export function setDispatcher(next: Dispatcher | undefined): void {
  dispatcher = next;
}

/**
 * Sends jobs after their rows are committed. Best effort: if the queue is
 * unreachable the rows stay QUEUED and the worker's reconciler sends them
 * when it (re)starts.
 */
export async function dispatchJobs(items: DispatchItem[]): Promise<void> {
  if (!items.length) return;
  try {
    await jobDispatcher().send(items);
  } catch (error) {
    console.warn(
      `[queue] ${items.length} traitement(s) en attente du worker (file indisponible) :`,
      error instanceof Error ? error.message : error,
    );
  }
}

export async function cancelQueued(items: DispatchItem[]): Promise<void> {
  if (!items.length) return;
  try {
    await jobDispatcher().cancel(items);
  } catch (error) {
    console.warn("[queue] annulation dans la file impossible :", error instanceof Error ? error.message : error);
  }
}

export async function workerStatus(): Promise<{ state: "up" | "down" | "unknown"; workers: WorkerInfo[] }> {
  try {
    const workers = await jobDispatcher().workers();
    if (!workers) return { state: "unknown", workers: [] };
    return { state: workers.length ? "up" : "down", workers };
  } catch {
    return { state: "unknown", workers: [] };
  }
}
