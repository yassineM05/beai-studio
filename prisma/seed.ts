// Demo dataset (`npm run seed`):
//  - two schools (the second one shows isolation), classes with fixed join codes;
//  - one account per role, several students;
//  - Mme Claire Martin, a FICTIONAL physics teacher with a demo consent,
//    generated and published with her course, linked to her teacher account;
//  - Pythagore, a historical figure for the whole platform, published.
//
// The avatars go through the real services (encrypted uploads, consent,
// generation pipeline run in this process, manners validation, publication),
// with the configured AI adapters (simulated by default). Demo media are made
// with ffmpeg; nothing of a real person is used. See prisma/demo/seed-demo.ts.
//
// Idempotent: a rerun completes what is missing and leaves the rest as it is
// (a teacher whose consent was withdrawn is never brought back). Accounts and
// the shared password are listed in README.md. Never run against production.

import { db, disconnectDb } from "../src/server/db.ts";
import { loadLocalEnv } from "../src/server/env.ts";
import { seedDemo } from "./demo/seed-demo.ts";

loadLocalEnv();

if (process.env.NODE_ENV === "production") {
  console.error("Seed refusé en production.");
  process.exit(1);
}

async function main() {
  const report = await seedDemo({ password: process.env.SEED_PASSWORD });
  console.info("Seed terminé.");
  for (const line of report.lines) console.info(`  • ${line}`);
  console.info(
    `  • Comptes : ${await db.user.count()} · écoles : ${await db.school.count()} · classes : ${await db.classroom.count()}` +
      (report.simulated.length ? ` · IA simulée (${report.simulated.join(", ")})` : ""),
  );
  console.info("  • Identifiants de démonstration : voir README.md, « Comptes de démonstration ».");
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(disconnectDb);
