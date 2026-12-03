import { z } from "zod";

// Server configuration, validated once on first use (not at import time, so
// `next build` works without secrets). Next.js loads .env.local by itself;
// standalone scripts call loadLocalEnv() first.
//
// Files under src/server use relative imports with explicit ".ts" extensions so
// Node can run the seed and the worker directly (native type stripping).

const bool = z
  .enum(["true", "false", "1", "0"])
  .transform((v) => v === "true" || v === "1");

const base64Key = z
  .string()
  .refine((v) => Buffer.from(v, "base64").length === 32, "doit encoder 32 octets en base64");

const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  DATABASE_URL: z.string().url(),
  BETTER_AUTH_SECRET: z.string().min(32),
  BETTER_AUTH_URL: z.string().url().default("http://localhost:3000"),

  STORAGE_DIR: z.string().default("./storage"),
  STORAGE_MASTER_KEY: base64Key,
  FILE_LINK_SECRET: z.string().min(32),
  FILE_LINK_TTL_SECONDS: z.coerce.number().int().positive().default(300),

  FFPROBE_PATH: z.string().default("ffprobe"),
  MAIL_PROVIDER: z.enum(["dev"]).default("dev"),
  DELETE_RAW_VIDEO_AFTER_EXTRACTION: bool.default(true),

  // Upload limits (MB) — see src/server/uploads/rules.ts for formats and durations.
  UPLOAD_MAX_IMAGE_MB: z.coerce.number().positive().default(20),
  UPLOAD_MAX_AUDIO_MB: z.coerce.number().positive().default(50),
  UPLOAD_MAX_VIDEO_MB: z.coerce.number().positive().default(1024),
  UPLOAD_MAX_DOCUMENT_MB: z.coerce.number().positive().default(50),
});

export type Env = z.infer<typeof schema>;

let cached: Env | undefined;

export function env(): Env {
  if (cached) return cached;
  const parsed = schema.safeParse(process.env);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((i) => `  - ${i.path.join(".")}: ${i.message}`)
      .join("\n");
    throw new Error(`Configuration serveur invalide (voir .env.example) :\n${issues}`);
  }
  cached = parsed.data;
  return cached;
}

/** For standalone Node scripts (seed, worker). Next.js does this on its own. */
export function loadLocalEnv(): void {
  for (const file of [".env.local", ".env"]) {
    try {
      process.loadEnvFile(file);
    } catch {
      // file absent
    }
  }
}

/** Tests swap process.env between cases. */
export function resetEnvCache(): void {
  cached = undefined;
}
