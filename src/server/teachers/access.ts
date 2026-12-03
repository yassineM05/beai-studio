import type { Teacher } from "../../generated/prisma/client.ts";
import { canManageTeacher, type SessionUser } from "../auth/permissions.ts";
import { db, type Tx } from "../db.ts";
import { notFound } from "../errors.ts";

/**
 * Loads a teacher the actor may manage. Teachers of other schools answer
 * "not found" rather than "forbidden" so their existence doesn't leak.
 */
export async function loadManagedTeacher(actor: SessionUser, teacherId: string): Promise<Teacher> {
  const teacher = await db.teacher.findUnique({ where: { id: teacherId } });
  if (!teacher || !canManageTeacher(actor, teacher)) throw notFound("Professeur introuvable.");
  return teacher;
}

/**
 * Row lock serializing consent, upload, generation and withdrawal for one
 * teacher, so a withdrawal can't interleave with a generation request.
 */
export async function lockTeacher(tx: Tx, teacherId: string): Promise<void> {
  await tx.$queryRaw`SELECT id FROM teachers WHERE id = ${teacherId} FOR UPDATE`;
}

export async function activeConsent(teacherId: string, client: Tx | typeof db = db) {
  return client.consentRecord.findFirst({
    where: { teacherId, status: "ACTIVE" },
    orderBy: { recordedAt: "desc" },
  });
}
