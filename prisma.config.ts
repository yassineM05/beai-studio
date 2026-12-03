import { defineConfig } from "prisma/config";

// Prisma 7 no longer loads .env files on its own. Node's built-in loader keeps us
// free of a dotenv dependency; a missing file is fine (CI sets real env vars).
for (const file of [".env.local", ".env"]) {
  try {
    process.loadEnvFile(file);
  } catch {
    // file absent
  }
}

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "node prisma/seed.ts",
  },
  datasource: {
    url: process.env.DATABASE_URL ?? "",
  },
});
