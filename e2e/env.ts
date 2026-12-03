// Shared by playwright.config.ts, e2e/serve.ts (run by Node directly, hence the
// relative ".ts" imports) and the specs: where the end-to-end app listens and
// which database it owns.

export const E2E_PORT = Number(process.env.E2E_PORT || 3100);
export const E2E_URL = `http://localhost:${E2E_PORT}`;

/** Password of every seeded account in the throwaway E2E database. */
export const E2E_PASSWORD = "E2E-Classe-Demo-2026";

export function loadLocalEnvFiles(): void {
  for (const file of [".env.local", ".env"]) {
    try {
      process.loadEnvFile(file);
    } catch {
      // file absent
    }
  }
}

/**
 * The E2E database: DATABASE_URL_E2E, or DATABASE_URL with the database renamed
 * to beai_e2e. It is dropped and recreated on every run, so its name must say
 * "e2e" and it can never be the development or the unit-test database.
 */
export function e2eDatabaseUrl(): string {
  const explicit = process.env.DATABASE_URL_E2E;
  const base = explicit || process.env.DATABASE_URL;
  if (!base) throw new Error("DATABASE_URL manquant (voir .env.example).");
  const url = new URL(base);
  if (!explicit) url.pathname = "/beai_e2e";
  const name = decodeURIComponent(url.pathname.slice(1));
  if (!/^[a-z0-9_]*e2e[a-z0-9_]*$/i.test(name)) {
    throw new Error(`La base E2E est recréée à chaque lancement : son nom doit contenir « e2e » (reçu : ${name}).`);
  }
  for (const other of [process.env.DATABASE_URL, process.env.DATABASE_URL_TEST]) {
    if (!other) continue;
    const o = new URL(other);
    if (o.host === url.host && o.pathname === url.pathname) {
      throw new Error("La base E2E doit être distincte des bases de développement et de test.");
    }
  }
  return url.toString();
}
