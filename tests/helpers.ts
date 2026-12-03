import { randomUUID } from "node:crypto";
import { createReadStream } from "node:fs";
import path from "node:path";
import { inject } from "vitest";
import type { Role } from "../src/generated/prisma/client.ts";
import type { SessionUser } from "../src/server/auth/permissions.ts";
import { db } from "../src/server/db.ts";
import { AppError } from "../src/server/errors.ts";
import { ingestTeacherUpload } from "../src/server/teachers/files.ts";
import { UploadError } from "../src/server/uploads/errors.ts";
import { CONSENT_TERMS_VERSION } from "../src/lib/teacher-schema.ts";
import type { UploadKind } from "../src/lib/upload-rules.ts";

export function fixture(name: string): string {
  return path.join(inject("fixturesDir"), name);
}

/** Empties every table of the test database (migrations table excepted). */
export async function resetDatabase(): Promise<void> {
  const url = process.env.DATABASE_URL ?? "";
  if (!/test/i.test(new URL(url).pathname)) throw new Error("Refus : ce n'est pas la base de test.");
  const tables = await db.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables
    WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
  if (tables.length) {
    const list = tables.map((t) => `"public"."${t.tablename}"`).join(", ");
    await db.$executeRawUnsafe(`TRUNCATE TABLE ${list} RESTART IDENTITY CASCADE`);
  }
}

let counter = 0;

export async function makeSchool(name = "Lycée test") {
  counter += 1;
  return db.school.create({ data: { name, slug: `ecole-${counter}-${randomUUID().slice(0, 8)}` } });
}

export async function makeUser(role: Role, schoolId: string | null, name = `Utilisateur ${role}`) {
  const user = await db.user.create({
    data: {
      id: randomUUID(),
      name,
      email: `${randomUUID()}@beai.test`,
      emailVerified: true,
      role,
      schoolId,
    },
  });
  return { id: user.id, name: user.name, email: user.email, role: user.role, schoolId: user.schoolId } satisfies SessionUser;
}

export const IDENTITY = {
  displayName: "Claire Martin",
  honorific: "Mme",
  subjects: ["Physique-Chimie"],
  levels: ["Seconde"],
  languages: ["fr"],
};

/** A historical figure as an admin would describe it (P5). */
export const HISTORICAL_IDENTITY = {
  kind: "HISTORICAL" as const,
  displayName: "Pythagore",
  honorific: null,
  subjects: ["Mathématiques"],
  levels: ["4e"],
  languages: ["fr"],
  era: "Grèce antique, VIe siècle av. J.-C.",
  birthYear: -570,
  deathYear: -495,
  bio: "Philosophe et mathématicien grec, fondateur d'une communauté savante à Crotone.",
  sources:
    "Né à Samos vers 570 av. J.-C., il fonde une école à Crotone. Enseigne par questions, " +
    "impose le silence aux nouveaux disciples. Maxime attribuée : « Tout est nombre ».",
};

export function upload(actor: SessionUser, teacherId: string, kind: UploadKind, file: string) {
  return ingestTeacherUpload({
    actor,
    teacherId,
    kind,
    body: createReadStream(fixture(file)),
    originalName: file,
  });
}

export function consentInput(documentFileId: string, scopes = ["FACE", "VOICE", "MANNERS", "VIDEO", "COURSE_MATERIALS"]) {
  return {
    signerName: "Claire Martin",
    signedAt: new Date(Date.now() - 86_400_000).toISOString(),
    scopes,
    documentFileId,
    termsVersion: CONSENT_TERMS_VERSION,
    attestation: true,
  };
}

/** Awaits a promise expected to fail with an expected (coded) error and returns it. */
export async function rejection(promise: Promise<unknown>): Promise<AppError | UploadError> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof AppError || error instanceof UploadError) return error;
    throw error;
  }
  throw new Error("Un refus était attendu");
}

export async function auditActions(teacherId: string): Promise<string[]> {
  const rows = await db.auditLog.findMany({
    where: { OR: [{ targetId: teacherId }, { metadata: { path: ["teacherId"], equals: teacherId } }] },
    orderBy: { createdAt: "asc" },
    select: { action: true },
  });
  return rows.map((r) => r.action);
}
