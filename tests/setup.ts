import { randomBytes } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, inject } from "vitest";
import { disconnectDb } from "../src/server/db.ts";
import { loadLocalEnv, resetEnvCache } from "../src/server/env.ts";
import { setDispatcher } from "../src/server/jobs/queue.ts";
import { setBlobStore } from "../src/server/storage/blob-store.ts";
import { memoryQueue } from "./queue-helpers.ts";

// Per test file: point everything at the test database and a throwaway storage
// folder with throwaway keys. The dev database and ./storage are never touched.

const storageDir = mkdtempSync(path.join(os.tmpdir(), "beai-storage-"));

process.env.DATABASE_URL = inject("databaseUrl");
process.env.STORAGE_DIR = storageDir;
process.env.STORAGE_MASTER_KEY = randomBytes(32).toString("base64");
process.env.FILE_LINK_SECRET = randomBytes(32).toString("hex");
process.env.BETTER_AUTH_SECRET ??= randomBytes(32).toString("hex");
// Simulated AI adapters answer at once in tests.
process.env.AI_MOCK_DELAY_MS = "0";
process.env.TUTOR_MOCK_SEGMENT_DELAY_MS = "0";
loadLocalEnv(); // fills what is still missing (FFPROBE_PATH…), never overrides the above
resetEnvCache();
setBlobStore(undefined);
// Jobs never reach pg-boss unless a test starts a real worker.
setDispatcher(memoryQueue());

afterAll(async () => {
  await disconnectDb();
  rmSync(storageDir, { recursive: true, force: true });
});
