// Generation worker: `npm run worker` (a separate process from the web app).
// Runs the AI pipeline jobs queued by the admin pages.
import { loadLocalEnv } from "../server/env.ts";

loadLocalEnv();

const { startWorker } = await import("../server/jobs/worker.ts");
const { JOB_SETTINGS } = await import("../server/jobs/queue.ts");
const { aiStatus } = await import("../server/ai/registry.ts");
const { disconnectDb } = await import("../server/db.ts");

let worker: Awaited<ReturnType<typeof startWorker>>;
try {
  worker = await startWorker();
} catch (error) {
  console.error("[worker] démarrage impossible :", error instanceof Error ? error.message : error);
  process.exit(1);
}

const queues = Object.values(JOB_SETTINGS).map((s) => s.queue);
const simulated = aiStatus().filter((s) => s.info?.simulated).map((s) => s.env);
console.info(`[worker] prêt — files : ${queues.join(", ")}`);
if (simulated.length) console.info(`[worker] adaptateurs de démonstration : ${simulated.join(", ")}`);

let stopping = false;
async function shutdown(signal: string) {
  if (stopping) return;
  stopping = true;
  console.info(`[worker] ${signal} : arrêt après les traitements en cours…`);
  await worker.stop().catch((error: unknown) => console.error(error));
  await disconnectDb();
  process.exit(0);
}
process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));
