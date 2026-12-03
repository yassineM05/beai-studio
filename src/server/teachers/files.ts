import { randomUUID } from "node:crypto";
import { rm } from "node:fs/promises";
import path from "node:path";
import type { Readable } from "node:stream";
import type { TeacherKind } from "../../generated/prisma/client.ts";
import { UPLOAD_KINDS, uploadRules, type UploadKind } from "../../lib/upload-rules.ts";
import { CONSENT_SCOPE_LABELS, type ConsentScope } from "../../lib/teacher-schema.ts";
import { audit, type RequestMeta } from "../audit.ts";
import { canManageTeacher, type SessionUser } from "../auth/permissions.ts";
import { db, type Tx } from "../db.ts";
import { env } from "../env.ts";
import { badRequest, conflict, notFound } from "../errors.ts";
import { dispatchJobs, type DispatchItem } from "../jobs/queue.ts";
import { deleteEncrypted, encryptToStore } from "../storage/encrypted-files.ts";
import { UploadError } from "../uploads/errors.ts";
import { receiveToTemp } from "../uploads/receive.ts";
import { validateUpload } from "../uploads/validate.ts";
import { activeConsent, loadManagedTeacher, lockTeacher } from "./access.ts";

/** What can be uploaded for each kind of teacher. */
export const ALLOWED_UPLOADS: Record<TeacherKind, UploadKind[]> = {
  REAL: [
    "CONSENT_DOCUMENT",
    "FACE_PHOTO",
    "BODY_PHOTO",
    "VOICE_SAMPLE",
    "TEACHING_VIDEO",
    "COURSE_MATERIAL",
  ],
  HISTORICAL: ["REFERENCE_PORTRAIT", "COURSE_MATERIAL"],
};

/** Consent scope a real teacher must have granted before each upload kind. */
export const CONSENT_SCOPE_FOR_UPLOAD: Partial<Record<UploadKind, ConsentScope>> = {
  FACE_PHOTO: "FACE",
  BODY_PHOTO: "FACE",
  VOICE_SAMPLE: "VOICE",
  TEACHING_VIDEO: "VIDEO",
  COURSE_MATERIAL: "COURSE_MATERIALS",
};

export function effectiveUploadRules() {
  const e = env();
  return uploadRules({
    image: e.UPLOAD_MAX_IMAGE_MB,
    audio: e.UPLOAD_MAX_AUDIO_MB,
    video: e.UPLOAD_MAX_VIDEO_MB,
    document: e.UPLOAD_MAX_DOCUMENT_MB,
  });
}

export function isUploadKind(value: unknown): value is UploadKind {
  return typeof value === "string" && (UPLOAD_KINDS as readonly string[]).includes(value);
}

function cleanFileName(name: string): string {
  const base = path.basename(name.replace(/\\/g, "/")).normalize("NFC");
  const safe = base.replace(/[\u0000-\u001f\u007f<>:"/\\|?*]/g, "_").trim();
  return (safe || "fichier").slice(0, 160);
}

async function consentGate(
  teacherId: string,
  kind: TeacherKind,
  upload: UploadKind,
  client: Tx | typeof db = db,
) {
  const scope = CONSENT_SCOPE_FOR_UPLOAD[upload];
  if (kind !== "REAL" || !scope) return;
  const consent = await activeConsent(teacherId, client);
  if (!consent) {
    throw conflict(
      "consent_required",
      "Enregistrez d'abord le consentement signé du professeur : aucune donnée biométrique n'est acceptée sans lui.",
    );
  }
  if (!consent.scopes.includes(scope)) {
    throw conflict(
      "consent_scope",
      `Le consentement signé ne couvre pas « ${CONSENT_SCOPE_LABELS[scope].label} ».`,
    );
  }
}

export type IngestInput = {
  actor: SessionUser;
  teacherId: string;
  kind: unknown;
  body: ReadableStream<Uint8Array> | Readable | null;
  originalName: string;
  contentLength?: number | null;
  request?: RequestMeta;
};

/**
 * Receives one upload for a teacher: permission and consent checks, streamed
 * receive with size cap, validation from the file's bytes, encryption, then the
 * database row. Single-file kinds replace the previous file.
 */
export async function ingestTeacherUpload(input: IngestInput) {
  const { actor, teacherId, request } = input;
  const teacher = await loadManagedTeacher(actor, teacherId);
  if (!isUploadKind(input.kind)) throw badRequest("invalid_kind", "Type de fichier inconnu.");
  const kind = input.kind;
  if (!ALLOWED_UPLOADS[teacher.kind].includes(kind)) {
    throw badRequest("kind_not_allowed", "Ce type de fichier ne s'applique pas à ce professeur.");
  }
  if (teacher.status === "CONSENT_WITHDRAWN" && kind !== "CONSENT_DOCUMENT") {
    throw conflict("consent_withdrawn", "Le consentement de ce professeur a été retiré.");
  }

  const auditRejection = (code: string) =>
    audit({
      actor,
      action: "file.rejected",
      targetType: "teacher",
      targetId: teacher.id,
      schoolId: teacher.schoolId,
      metadata: { teacherId: teacher.id, kind, code },
      request,
    });

  try {
    await consentGate(teacher.id, teacher.kind, kind);
  } catch (error) {
    await auditRejection((error as { code?: string }).code ?? "consent");
    throw error;
  }

  const rule = effectiveUploadRules()[kind];
  const maxBytes = rule.maxMB * 1024 * 1024;
  if (input.contentLength && input.contentLength > maxBytes) {
    await auditRejection("too_large");
    throw new UploadError("too_large", `Le fichier dépasse la taille maximale (${rule.maxMB} Mo).`);
  }

  const originalName = cleanFileName(input.originalName);
  let received;
  try {
    received = await receiveToTemp(input.body, maxBytes);
  } catch (error) {
    if (error instanceof UploadError) await auditRejection(error.code);
    throw error;
  }

  try {
    let validated;
    try {
      validated = await validateUpload(rule, received.path, originalName);
    } catch (error) {
      if (error instanceof UploadError) await auditRejection(error.code);
      throw error;
    }

    const encrypted = await encryptToStore(received.path);
    try {
      const { file, replaced, indexing } = await db.$transaction(async (tx) => {
        await lockTeacher(tx, teacher.id);
        // Consent may have been withdrawn while the file was uploading.
        await consentGate(teacher.id, teacher.kind, kind, tx);

        const replaced = rule.multiple
          ? []
          : await tx.storedFile.findMany({
              where: { teacherId: teacher.id, kind, consentRecord: { is: null } },
              select: { id: true, storageKey: true },
            });

        const file = await tx.storedFile.create({
          data: {
            teacherId: teacher.id,
            kind,
            originalName,
            mimeType: validated.mimeType,
            sizeBytes: BigInt(received.size),
            sha256: received.sha256,
            ...encrypted,
            biometric: rule.biometric,
            durationMs: validated.durationMs,
            width: validated.width,
            height: validated.height,
            uploadedById: actor.id,
          },
        });

        let indexing: DispatchItem | null = null;
        if (kind === "COURSE_MATERIAL") {
          const doc = await tx.knowledgeDoc.create({
            data: { teacherId: teacher.id, fileId: file.id, title: originalName },
          });
          // Already generated: index the new material now rather than at the next generation.
          const current = await tx.teacher.findUniqueOrThrow({
            where: { id: teacher.id },
            select: { status: true },
          });
          if (current.status === "REVIEW" || current.status === "PUBLISHED") {
            indexing = await tx.generationJob.create({
              data: {
                teacherId: teacher.id,
                type: "KNOWLEDGE_INDEXING",
                input: { knowledgeDocId: doc.id, fileId: file.id },
                requestedById: actor.id,
                queueJobId: randomUUID(),
              },
            });
          }
        }
        if (replaced.length) {
          await tx.storedFile.deleteMany({ where: { id: { in: replaced.map((r) => r.id) } } });
        }

        await audit(
          {
            actor,
            action: "file.uploaded",
            targetType: "file",
            targetId: file.id,
            schoolId: teacher.schoolId,
            metadata: {
              teacherId: teacher.id,
              kind,
              sizeBytes: received.size,
              durationMs: validated.durationMs,
              biometric: rule.biometric,
              replaced: replaced.map((r) => r.id),
            },
            request,
          },
          tx,
        );
        return { file, replaced, indexing };
      });

      await Promise.allSettled(replaced.map((r) => deleteEncrypted(r.storageKey)));
      if (indexing) await dispatchJobs([indexing]);
      return { file, warnings: validated.warnings };
    } catch (error) {
      await deleteEncrypted(encrypted.storageKey);
      throw error;
    }
  } finally {
    await rm(received.path, { force: true });
  }
}

export async function deleteTeacherFile(actor: SessionUser, fileId: string, request?: RequestMeta) {
  const file = await db.storedFile.findUnique({
    where: { id: fileId },
    include: { teacher: true, consentRecord: { select: { id: true } } },
  });
  if (!file || !file.teacher || !canManageTeacher(actor, file.teacher)) {
    throw notFound("Fichier introuvable.");
  }
  if (file.consentRecord) {
    throw conflict(
      "consent_document",
      "Ce document prouve un consentement enregistré et ne peut pas être supprimé.",
    );
  }
  await db.$transaction(async (tx) => {
    await tx.knowledgeDoc.deleteMany({ where: { fileId: file.id } });
    await tx.storedFile.delete({ where: { id: file.id } });
    await audit(
      {
        actor,
        action: "file.deleted",
        targetType: "file",
        targetId: file.id,
        schoolId: file.teacher?.schoolId,
        metadata: { teacherId: file.teacherId, kind: file.kind },
        request,
      },
      tx,
    );
  });
  await deleteEncrypted(file.storageKey);
}
