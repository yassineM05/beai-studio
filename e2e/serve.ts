// Started by Playwright (webServer in playwright.config.ts): an app of its own
// for the end-to-end tests, as close to production as the machine allows.
//  1. drops and recreates the E2E database (never the dev or test one), migrates it;
//  2. loads the demo dataset into it (`npm run seed`, simulated AI);
//  3. starts the production build (`next start`) and the generation worker.
// Secrets are random on every run; uploads go to a temporary folder.

import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import pg from "pg";
import { E2E_PASSWORD, E2E_PORT, E2E_URL, e2eDatabaseUrl, loadLocalEnvFiles } from "./env.ts";

loadLocalEnvFiles();

if (!existsSync(".next/BUILD_ID")) {
  console.error("[e2e] Aucun build de production : lancez « npm run test:e2e » (next build, puis Playwright).");
  process.exit(1);
}

const PROVIDERS = [
  "AVATAR_PROVIDER",
  "VOICE_CLONER_PROVIDER",
  "VOICE_PROVIDER",
  "LIPSYNC_PROVIDER",
  "STT_PROVIDER",
  "MANNER_PROVIDER",
  "TUTOR_LLM_PROVIDER",
  "EMBEDDING_PROVIDER",
  "CONTENT_GUARD_PROVIDER",
  "AUDIO_WATERMARK_PROVIDER",
];

const databaseUrl = e2eDatabaseUrl();
const storageDir = path.join(os.tmpdir(), "beai-e2e-storage");

const env: NodeJS.ProcessEnv = {
  ...process.env,
  DATABASE_URL: databaseUrl,
  BETTER_AUTH_SECRET: randomBytes(32).toString("hex"),
  BETTER_AUTH_URL: E2E_URL,
  STORAGE_DIR: storageDir,
  STORAGE_MASTER_KEY: randomBytes(32).toString("base64"),
  FILE_LINK_SECRET: randomBytes(32).toString("hex"),
  MAIL_PROVIDER: "dev",
  PGBOSS_SCHEMA: "pgboss",
  SEED_PASSWORD: E2E_PASSWORD,
  // Simulated AI only: no model, no network call.
  ...Object.fromEntries(PROVIDERS.map((name) => [name, "mock"])),
  AI_ALLOW_MOCKS: "true",
  AI_MOCK_DELAY_MS: "0",
  TUTOR_MOCK_SEGMENT_DELAY_MS: "60",
};
// Migrations and seed run without NODE_ENV (the seed refuses "production").
Reflect.deleteProperty(env, "NODE_ENV");

async function recreateDatabase(url: string): Promise<void> {
  // The name was checked by e2eDatabaseUrl() (letters, digits, "_" and "e2e").
  const name = decodeURIComponent(new URL(url).pathname.slice(1));
  const maintenance = new URL(url);
  maintenance.pathname = "/postgres";
  const client = new pg.Client({ connectionString: maintenance.toString() });
  await client.connect();
  try {
    await client.query(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`);
    await client.query(`CREATE DATABASE "${name}"`);
  } finally {
    await client.end();
  }
}

function run(args: string[]): void {
  execFileSync(process.execPath, args, { env, stdio: "inherit", windowsHide: true });
}

const children: ChildProcess[] = [];
let stopping = false;

function stop(code: number): void {
  if (stopping) return;
  stopping = true;
  for (const child of children) if (child.exitCode === null) child.kill();
  process.exitCode = code;
  setTimeout(() => process.exit(code), 3000).unref();
}

function start(name: string, args: string[]): void {
  const child = spawn(process.execPath, args, {
    env: { ...env, NODE_ENV: "production" },
    stdio: "inherit",
    windowsHide: true,
  });
  child.on("exit", (code, signal) => {
    if (stopping) return;
    console.error(`[e2e] ${name} s'est arrêté (${signal ?? code}).`);
    stop(1);
  });
  children.push(child);
}

process.on("SIGINT", () => stop(0));
process.on("SIGTERM", () => stop(0));

await recreateDatabase(databaseUrl);
rmSync(storageDir, { recursive: true, force: true });
mkdirSync(storageDir, { recursive: true });

run([path.resolve("node_modules/prisma/build/index.js"), "migrate", "deploy"]);
run([path.resolve("prisma/seed.ts")]);

start("next start", [path.resolve("node_modules/next/dist/bin/next"), "start", "--port", String(E2E_PORT)]);
start("worker", [path.resolve("src/worker/main.ts")]);
