import { Prisma } from "../../generated/prisma/client.ts";
import { consentSchema, withdrawConsentSchema } from "../../lib/teacher-schema.ts";
import { audit, type RequestMeta } from "../audit.ts";
import { canWithdrawConsent, type SessionUser } from "../auth/permissions.ts";
import { adapterFor } from "../ai/registry.ts";
import { db } from "../db.ts";
import { badRequest, conflict, notFound } from "../errors.ts";
import { cancelQueued } from "../jobs/queue.ts";
import { deleteEncrypted } from "../storage/encrypted-files.ts";
import { activeConsent, loadManagedTeacher, lockTeacher } from "./access.ts";

export async function recordConsent(
  actor: SessionUser,
  teacherId: string,
  input: unknown,
  request?: RequestMeta,
) {
  const teacher = await loadManagedTeacher(actor, teacherId);
  if (teacher.kind !== "REAL") {
    throw badRequest("not_applicable", "Les figures historiques ne nécessitent pas de consentement.");
  }
  const data = consentSchema.parse(input);

  return db.$transaction(async (tx) => {
    await lockTeacher(tx, teacher.id);
    if (await activeConsent(teacher.id, tx)) {
      throw conflict("consent_exists", "Un consentement actif est déjà enregistré pour ce professeur.");
    }
    const document = await tx.storedFile.findUnique({
      where: { id: data.documentFileId },
      include: { consentRecord: { select: { id: true } } },
    });
    if (!document || document.teacherId !== teacher.id || document.kind !== "CONSENT_DOCUMENT") {
      throw badRequest("invalid_document", "Document de consentement introuvable.");
    }
    if (document.consentRecord) {
      throw badRequest(
        "document_used",
        "Ce document prouve déjà un consentement précédent. Téléversez le nouveau document signé.",
      );
    }

    const consent = await tx.consentRecord.create({
      data: {
        teacherId: teacher.id,
        termsVersion: data.termsVersion,
        scopes: data.scopes,
        signerName: data.signerName,
        signedAt: data.signedAt,
        signedDocumentFileId: document.id,
        recordedById: actor.id,
      },
    });
    if (teacher.status === "CONSENT_WITHDRAWN") {
      await tx.teacher.update({
        where: { id: teacher.id },
        data: { status: "DRAFT", withdrawnAt: null },
      });
    }
    await audit(
      {
        actor,
        action: "consent.recorded",
        targetType: "consent",
        targetId: consent.id,
        schoolId: teacher.schoolId,
        metadata: {
          teacherId: teacher.id,
          scopes: data.scopes,
          termsVersion: data.termsVersion,
          documentFileId: document.id,
        },
        request,
      },
      tx,
    );
    return consent;
  });
}

export type WithdrawalReport = {
  files: number;
  avatarAssets: number;
  voiceProfiles: number;
  mannerProfiles: number;
  knowledgeDocs: number;
  conversations: number;
  cancelledJobs: number;
  /** Cloned voices held by a provider, deleted through its VoiceCloner after the commit. */
  providerVoices: { provider: string; providerVoiceId: string }[];
  /** Provider-side deletions that failed (logged and audited, to be retried). */
  providerVoiceFailures: number;
  storageFailures: number;
};

/**
 * Deletes cloned voices on the provider side. Each voice goes to the adapter
 * that created it (stored on VoiceProfile.provider), even if the configured
 * one has changed since. deleteVoice is idempotent, so a retry is safe.
 */
async function deleteProviderVoices(voices: WithdrawalReport["providerVoices"]) {
  const results = await Promise.allSettled(
    voices.map(async (v) => adapterFor("voiceCloner", v.provider).deleteVoice(v.providerVoiceId)),
  );
  return voices
    .map((v, i) => ({ ...v, result: results[i] }))
    .filter((v) => v.result.status === "rejected")
    .map(({ provider, providerVoiceId, result }) => ({
      provider,
      providerVoiceId,
      error: result.status === "rejected" && result.reason instanceof Error ? result.reason.message : "erreur inconnue",
    }));
}

function sameName(a: string, b: string): boolean {
  const norm = (s: string) =>
    s.normalize("NFD").replace(/\p{Diacritic}/gu, "").replace(/\s+/g, " ").trim().toLowerCase();
  return norm(a) === norm(b);
}

/**
 * Withdraws consent and purges everything derived from the teacher's person:
 * raw biometric files, avatar, cloned voice, manners, course index, the
 * students' conversations with the avatar, and pending jobs. Kept: the teacher
 * row (marked CONSENT_WITHDRAWN), the consent record with its signed document,
 * and the audit trail — the legal proof of consent and of its withdrawal.
 */
export async function withdrawConsent(
  actor: SessionUser,
  teacherId: string,
  input: unknown,
  request?: RequestMeta,
): Promise<WithdrawalReport> {
  const teacher = await db.teacher.findUnique({ where: { id: teacherId } });
  if (!teacher || !canWithdrawConsent(actor, teacher)) throw notFound("Professeur introuvable.");
  const data = withdrawConsentSchema.parse(input);
  if (!sameName(data.confirmName, teacher.displayName)) {
    throw badRequest("confirm_mismatch", "Le nom saisi ne correspond pas à celui du professeur.");
  }

  const now = new Date();
  const { storageKeys, report, pending } = await db.$transaction(
    async (tx) => {
      await lockTeacher(tx, teacher.id);
      const consent = await activeConsent(teacher.id, tx);
      if (!consent) throw conflict("no_active_consent", "Aucun consentement actif à retirer.");

      await tx.consentRecord.updateMany({
        where: { teacherId: teacher.id, status: "ACTIVE" },
        data: {
          status: "WITHDRAWN",
          withdrawnAt: now,
          withdrawnById: actor.id,
          withdrawalReason: data.reason || null,
        },
      });

      const files = await tx.storedFile.findMany({
        where: { teacherId: teacher.id, kind: { not: "CONSENT_DOCUMENT" } },
        select: { id: true, storageKey: true },
      });
      const voices = await tx.voiceProfile.findMany({
        where: { teacherId: teacher.id, providerVoiceId: { not: null } },
        select: { provider: true, providerVoiceId: true },
      });

      const avatarAssets = await tx.avatarAsset.deleteMany({ where: { teacherId: teacher.id } });
      const voiceProfiles = await tx.voiceProfile.deleteMany({ where: { teacherId: teacher.id } });
      const mannerProfiles = await tx.mannerProfile.deleteMany({ where: { teacherId: teacher.id } });
      const knowledgeDocs = await tx.knowledgeDoc.deleteMany({ where: { teacherId: teacher.id } });
      const conversations = await tx.conversation.deleteMany({ where: { teacherId: teacher.id } });
      await tx.teacherAssignment.deleteMany({ where: { teacherId: teacher.id } });
      const pending = await tx.generationJob.findMany({
        where: { teacherId: teacher.id, status: { in: ["QUEUED", "RUNNING"] } },
        select: { id: true, type: true, queueJobId: true, maxAttempts: true },
      });
      // A running step notices within seconds, stops, and throws its result away.
      const cancelledJobs = await tx.generationJob.updateMany({
        where: { id: { in: pending.map((j) => j.id) } },
        data: { status: "CANCELLED", finishedAt: now, error: "Consentement retiré" },
      });
      // Job rows stay for traceability (provider, version), without payloads.
      await tx.generationJob.updateMany({
        where: { teacherId: teacher.id },
        data: { input: Prisma.DbNull, output: Prisma.DbNull },
      });
      await tx.storedFile.deleteMany({ where: { id: { in: files.map((f) => f.id) } } });
      await tx.teacher.update({
        where: { id: teacher.id },
        data: { status: "CONSENT_WITHDRAWN", withdrawnAt: now, publishedAt: null },
      });

      const report: WithdrawalReport = {
        files: files.length,
        avatarAssets: avatarAssets.count,
        voiceProfiles: voiceProfiles.count,
        mannerProfiles: mannerProfiles.count,
        knowledgeDocs: knowledgeDocs.count,
        conversations: conversations.count,
        cancelledJobs: cancelledJobs.count,
        providerVoices: voices.map((v) => ({
          provider: v.provider,
          providerVoiceId: v.providerVoiceId as string,
        })),
        providerVoiceFailures: 0,
        storageFailures: 0,
      };

      const bySelf = teacher.userId === actor.id;
      await audit(
        {
          actor,
          action: "consent.withdrawn",
          targetType: "consent",
          targetId: consent.id,
          schoolId: teacher.schoolId,
          metadata: { teacherId: teacher.id, bySelf, reason: data.reason ?? null },
          request,
        },
        tx,
      );
      await audit(
        {
          actor,
          action: "teacher.purged",
          targetType: "teacher",
          targetId: teacher.id,
          schoolId: teacher.schoolId,
          metadata: { ...report, providerVoices: report.providerVoices.length },
          request,
        },
        tx,
      );
      return { storageKeys: files.map((f) => f.storageKey), report, pending };
    },
    { timeout: 30_000 },
  );

  // Ciphertext is deleted after the commit. Without its row, it is unreadable
  // anyway (the wrapped key is gone), but we still remove it.
  const [results, voiceFailures] = await Promise.all([
    Promise.allSettled(storageKeys.map((key) => deleteEncrypted(key))),
    deleteProviderVoices(report.providerVoices),
    cancelQueued(pending),
  ]);
  report.storageFailures = results.filter((r) => r.status === "rejected").length;
  report.providerVoiceFailures = voiceFailures.length;
  if (report.storageFailures) {
    console.error(`[withdrawal] ${report.storageFailures} objet(s) chiffré(s) non supprimé(s)`, teacher.id);
  }
  if (report.providerVoices.length) {
    if (voiceFailures.length) {
      console.error(`[withdrawal] ${voiceFailures.length} voix non supprimée(s) chez le fournisseur`, teacher.id);
    }
    await audit({
      actor,
      action: "voice.provider_deleted",
      targetType: "teacher",
      targetId: teacher.id,
      schoolId: teacher.schoolId,
      metadata: {
        deleted: report.providerVoices.length - voiceFailures.length,
        failed: voiceFailures.length,
        failures: voiceFailures,
      },
      request,
    }).catch((error: unknown) => console.error("[withdrawal] audit impossible", error));
  }
  return report;
}
