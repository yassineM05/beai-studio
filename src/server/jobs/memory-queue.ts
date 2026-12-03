import type { Dispatcher, DispatchItem } from "./queue.ts";
import { RetryLater, runGenerationJob, type JobOutcome } from "./runner.ts";

/**
 * In-memory stand-in for pg-boss: records what the app sends and cancels, and
 * `drain()` runs the queued jobs in this process the way the worker would (a
 * RetryLater puts the job back in the queue, like pg-boss's retry). Used by the
 * tests and by the demo seed, which generates its avatars without a worker.
 */
export type MemoryQueue = Dispatcher & {
  sent: DispatchItem[];
  cancelled: DispatchItem[];
  pending: DispatchItem[];
  drain(options?: { maxRuns?: number }): Promise<Map<string, JobOutcome | "retry">[]>;
};

export function memoryQueue(): MemoryQueue {
  const q: MemoryQueue = {
    sent: [],
    cancelled: [],
    pending: [],
    async send(items) {
      for (const item of items) {
        q.sent.push(item);
        // Same queue job id twice is a no-op, as in pg-boss.
        if (!q.pending.some((p) => p.queueJobId === item.queueJobId)) q.pending.push(item);
      }
    },
    async cancel(items) {
      q.cancelled.push(...items);
      q.pending = q.pending.filter((p) => !items.some((i) => i.queueJobId === p.queueJobId));
    },
    async workers() {
      return [];
    },
    async drain({ maxRuns = 50 } = {}) {
      const rounds: Map<string, JobOutcome | "retry">[] = [];
      let runs = 0;
      while (q.pending.length && runs < maxRuns) {
        const batch = q.pending;
        q.pending = [];
        const round = new Map<string, JobOutcome | "retry">();
        for (const item of batch) {
          runs += 1;
          try {
            round.set(item.id, await runGenerationJob(item.id, { watchIntervalMs: 50 }));
          } catch (error) {
            if (!(error instanceof RetryLater)) throw error;
            round.set(item.id, "retry");
            q.pending.push(item);
          }
        }
        rounds.push(round);
      }
      return rounds;
    },
  };
  return q;
}
