import type { Prisma } from "../generated/prisma/client.ts";
import { db, type Tx } from "./db.ts";

// Append-only audit trail. Pass the transaction client when the audited change
// runs in a transaction, so the entry commits (or rolls back) with it.

export const AUDIT_ACTIONS = [
  "auth.sign_up",
  "school.created",
  "classroom.created",
  "user.invited",
  "teacher.created",
  "teacher.updated",
  "teacher.assigned",
  "consent.recorded",
  "consent.withdrawn",
  "file.uploaded",
  "file.rejected",
  "file.accessed",
  "file.deleted",
  "generation.requested",
  "generation.refused",
  "teacher.purged",
  "voice.provider_deleted",
  "generation.completed",
  "generation.failed",
  "generation.cancelled",
  "job.retried",
  "job.cancelled",
  "file.purged",
  "teacher.published",
  "teacher.unpublished",
  "manners.saved",
  "manners.activated",
  "tutor.guarded",
  "voice.selected",
] as const;

export type AuditAction = (typeof AUDIT_ACTIONS)[number];

export type AuditActor = { id: string; role: string } | null;

export type RequestMeta = { ipAddress?: string | null; userAgent?: string | null };

export type AuditEntry = {
  actor: AuditActor;
  action: AuditAction;
  targetType: "user" | "school" | "classroom" | "teacher" | "consent" | "file" | "job";
  targetId?: string | null;
  schoolId?: string | null;
  metadata?: Prisma.InputJsonValue;
  request?: RequestMeta;
};

export async function audit(entry: AuditEntry, client: Tx | typeof db = db): Promise<void> {
  await client.auditLog.create({
    data: {
      actorId: entry.actor?.id ?? null,
      actorRole: entry.actor?.role ?? null,
      action: entry.action,
      targetType: entry.targetType,
      targetId: entry.targetId ?? null,
      schoolId: entry.schoolId ?? null,
      metadata: entry.metadata,
      ipAddress: entry.request?.ipAddress ?? null,
      userAgent: entry.request?.userAgent?.slice(0, 300) ?? null,
    },
  });
}

/** Client address and agent from request headers (first hop of X-Forwarded-For). */
export function requestMeta(headers: Headers): RequestMeta {
  const forwarded = headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return {
    ipAddress: forwarded || headers.get("x-real-ip") || null,
    userAgent: headers.get("user-agent"),
  };
}
