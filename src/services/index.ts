import type { Services } from "./contracts";
import { httpServices } from "./http";
import { mockServices } from "./mock";
import { resetDb } from "./mock/db";

/**
 * Service registry. Defaults to the in-browser mock adapters.
 * Set NEXT_PUBLIC_API_MODE=http once the BEAI API gateway is available.
 */
export const services: Services =
  process.env.NEXT_PUBLIC_API_MODE === "http" ? httpServices : mockServices;

export const isDemoMode = services.mode === "mock";

/** Restores the seeded demo workspace. No-op against the real API. */
export function resetDemoData() {
  if (isDemoMode) resetDb();
}

export * from "./contracts";
