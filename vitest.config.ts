import path from "node:path";
import { defineConfig } from "vitest/config";

// Unit and integration tests. Integration tests run against the separate
// database in DATABASE_URL_TEST (migrated by tests/global-setup.ts) and share
// it, so test files run one after another.
export default defineConfig({
  resolve: {
    alias: { "@": path.resolve(import.meta.dirname, "src") },
  },
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
    globalSetup: ["tests/global-setup.ts"],
    setupFiles: ["tests/setup.ts"],
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 120_000,
  },
});
