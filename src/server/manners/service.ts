import { z } from "zod";
import type { MannerProfile as MannerRow, Prisma, Teacher } from "../../generated/prisma/client.ts";
import {
  DEFAULT_MANNER_PROFILE,
  MANNER_SCHEMA_VERSION,
  mannerProfileSchema,
  validMannerProfileSchema,
  type MannerProfile,
} from "../../lib/ai/manner-profile.ts";
import { audit, type RequestMeta } from "../audit.ts";
import type { SessionUser } from "../auth/permissions.ts";
import { db, type Tx } from "../db.ts";
import { conflict, notFound } from "../errors.ts";
import { activeConsent, loadManagedTeacher, lockTeacher } from "../teachers/access.ts";

// Review and correction of MannerProfiles. Versions are never edited once
// validated: an admin edits the draft (extracted, generated or typed by hand)
// and validates it, which archives the previously active version.

export type MannerVersionDto = {
  id: string;
  version: number;
  status: string;
  source: string;
  data: MannerProfile;
  /** False when the stored data no longer matches the current schema (shown, not editable as is). */
  valid: boolean;
  confidence: Record<string, number> | null;
  warnings: string[];
  provider: string | null;
  createdBy: string | null;
  updatedBy: string | null;
  createdAt: string;
  updatedAt: string;
  activatedAt: string | null;
};

async function names(ids: (string | null)[]) {
  const unique = [...new Set(ids.filter((x): x is string => !!x))];
  const users = unique.length
    ? await db.user.findMany({ where: { id: { in: unique } }, select: { id: true, name: true } })
    : [];
  return new Map(users.map((u) => [u.id, u.name]));
}

function toDto(row: MannerRow, who: Map<string, string>): MannerVersionDto {
  const parsed = mannerProfileSchema.safeParse(row.data);
  return {
    id: row.id,
    version: row.version,
    status: row.status,
    source: row.source,
    data: parsed.success ? parsed.data : DEFAULT_MANNER_PROFILE,
    valid: parsed.success,
    confidence: (row.confidence as Record<string, number> | null) ?? null,
    warnings: row.warnings,
    provider: row.provider ? `${row.provider} ${row.providerVersion ?? ""}`.trim() : null,
    createdBy: row.createdById ? (who.get(row.createdById) ?? null) : null,
    updatedBy: row.updatedById ? (who.get(row.updatedById) ?? null) : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    activatedAt: row.activatedAt?.toISOString() ?? null,
  };
}

/** Real teachers: manners describe the person, so the MANNERS scope must be granted. */
async function assertMayEdit(teacher: Teacher, client: Tx | typeof db = db): Promise<void> {
  if (teacher.status === "CONSENT_WITHDRAWN") {
    throw conflict("consent_withdrawn", "Le consentement de ce professeur a été retiré.");
  }
  if (teacher.kind !== "REAL") return;
  const consent = await activeConsent(teacher.id, client);
  if (!consent) throw conflict("consent_required", "Aucun consentement actif pour ce professeur.");
  if (!consent.scopes.includes("MANNERS")) {
    throw conflict("consent_scope", "Le consentement signé ne couvre pas les manières.");
  }
}

export async function mannerEditorView(actor: SessionUser, teacherId: string) {
  const teacher = await loadManagedTeacher(actor, teacherId);
  const rows = await db.mannerProfile.findMany({ where: { teacherId }, orderBy: { version: "desc" } });
  const who = await names(rows.flatMap((r) => [r.createdById, r.updatedById]));
  let editable = true;
  let blocked: string | null = null;
  try {
    await assertMayEdit(teacher);
  } catch (error) {
    editable = false;
    blocked = error instanceof Error ? error.message : "Modification impossible.";
  }
  return {
    teacher: {
      id: teacher.id,
      kind: teacher.kind,
      status: teacher.status,
      displayName: teacher.displayName,
      honorific: teacher.honorific,
      subjects: teacher.subjects,
      levels: teacher.levels,
    },
    versions: rows.map((r) => toDto(r, who)),
    defaults: DEFAULT_MANNER_PROFILE,
    editable,
    blocked,
  };
}

export type MannerEditorView = Awaited<ReturnType<typeof mannerEditorView>>;

export const saveMannerSchema = z.object({
  /** Version the edit started from; null for a profile typed from the defaults. */
  baseId: z.string().min(1).nullable(),
  data: validMannerProfileSchema,
});

/**
 * Saves the admin's edit. Editing the current draft updates it in place;
 * editing anything else creates a new draft version (and archives a draft
 * left over from before, so there is only ever one).
 */
export async function saveMannerDraft(actor: SessionUser, teacherId: string, input: unknown, request?: RequestMeta) {
  const teacher = await loadManagedTeacher(actor, teacherId);
  const { baseId, data } = saveMannerSchema.parse(input);
  const json = { ...data, schemaVersion: MANNER_SCHEMA_VERSION } as unknown as Prisma.InputJsonValue;

  const row = await db.$transaction(async (tx) => {
    await lockTeacher(tx, teacher.id);
    await assertMayEdit(await tx.teacher.findUniqueOrThrow({ where: { id: teacher.id } }), tx);
    const base = baseId ? await tx.mannerProfile.findFirst({ where: { id: baseId, teacherId } }) : null;
    if (baseId && !base) throw notFound("Version introuvable.");

    let saved: MannerRow;
    if (base?.status === "DRAFT") {
      saved = await tx.mannerProfile.update({
        where: { id: base.id },
        data: { data: json, updatedById: actor.id, schemaVersion: MANNER_SCHEMA_VERSION },
      });
    } else {
      await tx.mannerProfile.updateMany({ where: { teacherId, status: "DRAFT" }, data: { status: "ARCHIVED" } });
      const last = await tx.mannerProfile.findFirst({ where: { teacherId }, orderBy: { version: "desc" } });
      saved = await tx.mannerProfile.create({
        data: {
          teacherId,
          version: (last?.version ?? 0) + 1,
          schemaVersion: MANNER_SCHEMA_VERSION,
          status: "DRAFT",
          source: "MANUAL",
          data: json,
          createdById: actor.id,
          updatedById: actor.id,
        },
      });
    }
    await audit(
      {
        actor,
        action: "manners.saved",
        targetType: "teacher",
        targetId: teacherId,
        schoolId: teacher.schoolId,
        metadata: { teacherId, version: saved.version, mannerProfileId: saved.id, from: base?.version ?? null },
        request,
      },
      tx,
    );
    return saved;
  });
  return toDto(row, await names([row.createdById, row.updatedById]));
}

/** Validates a version: it becomes the one the avatar uses; the previous one is archived. */
export async function activateManner(actor: SessionUser, teacherId: string, versionId: string, request?: RequestMeta) {
  const teacher = await loadManagedTeacher(actor, teacherId);
  const row = await db.$transaction(async (tx) => {
    await lockTeacher(tx, teacher.id);
    await assertMayEdit(await tx.teacher.findUniqueOrThrow({ where: { id: teacher.id } }), tx);
    const target = await tx.mannerProfile.findFirst({ where: { id: versionId, teacherId } });
    if (!target) throw notFound("Version introuvable.");
    const parsed = validMannerProfileSchema.safeParse(target.data);
    if (!parsed.success) {
      throw conflict(
        "invalid_profile",
        "Ce profil est incomplet ou incohérent : corrigez-le et enregistrez-le avant de le valider.",
        parsed.error.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
      );
    }
    if (target.status === "ACTIVE") return target;
    await tx.mannerProfile.updateMany({ where: { teacherId, status: "ACTIVE" }, data: { status: "ARCHIVED" } });
    const activated = await tx.mannerProfile.update({
      where: { id: target.id },
      data: { status: "ACTIVE", activatedAt: new Date(), updatedById: actor.id },
    });
    await audit(
      {
        actor,
        action: "manners.activated",
        targetType: "teacher",
        targetId: teacherId,
        schoolId: teacher.schoolId,
        metadata: { teacherId, version: activated.version, mannerProfileId: activated.id, source: activated.source },
        request,
      },
      tx,
    );
    return activated;
  });
  return toDto(row, await names([row.createdById, row.updatedById]));
}

/** The profile the avatar speaks with: the active version, if valid. */
export async function activeMannerProfile(teacherId: string): Promise<{ id: string; version: number; data: MannerProfile } | null> {
  const row = await db.mannerProfile.findFirst({ where: { teacherId, status: "ACTIVE" } });
  if (!row) return null;
  const parsed = mannerProfileSchema.safeParse(row.data);
  return parsed.success ? { id: row.id, version: row.version, data: parsed.data } : null;
}
