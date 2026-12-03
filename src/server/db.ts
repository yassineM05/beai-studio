import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../generated/prisma/client.ts";

// One client per process, created on first use so `next build` doesn't need a
// database URL. In dev, Next.js re-evaluates modules on every edit, so the
// instance is parked on globalThis to avoid exhausting connections.

const globalForDb = globalThis as unknown as { __beaiDb?: PrismaClient };

function client(): PrismaClient {
  if (globalForDb.__beaiDb) return globalForDb.__beaiDb;
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL manquant (voir .env.example)");
  const instance = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
  globalForDb.__beaiDb = instance;
  return instance;
}

export const db = new Proxy({} as PrismaClient, {
  get(_target, prop) {
    const instance = client();
    const value = Reflect.get(instance, prop, instance);
    return typeof value === "function" ? value.bind(instance) : value;
  },
});

export type Db = PrismaClient;
/** Interactive transaction client, for helpers that must run inside db.$transaction. */
export type Tx = Parameters<Parameters<PrismaClient["$transaction"]>[0]>[0];

/** Closes the pool (scripts and tests). */
export async function disconnectDb(): Promise<void> {
  if (globalForDb.__beaiDb) {
    await globalForDb.__beaiDb.$disconnect();
    globalForDb.__beaiDb = undefined;
  }
}
