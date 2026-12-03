import { audit, type RequestMeta } from "./audit.ts";
import { canReadFile, type SessionUser } from "./auth/permissions.ts";
import { db } from "./db.ts";
import { AppError, notFound } from "./errors.ts";
import { signFileLink, verifyFileLink } from "./storage/crypto.ts";
import { openDecrypted } from "./storage/encrypted-files.ts";

async function loadReadableFile(actor: SessionUser, fileId: string) {
  const file = await db.storedFile.findUnique({
    where: { id: fileId },
    include: {
      teacher: { select: { id: true, schoolId: true, userId: true, status: true, kind: true } },
    },
  });
  if (!file || !canReadFile(actor, file)) throw notFound("Fichier introuvable.");
  return file;
}

/** Short-lived link bound to this user, for <img>/<audio>/<video> and downloads. */
export async function issueFileLink(actor: SessionUser, fileId: string) {
  const file = await loadReadableFile(actor, fileId);
  return signFileLink(file.id, actor.id);
}

export async function openFileDownload(
  actor: SessionUser,
  fileId: string,
  exp: string | null,
  sig: string | null,
  request?: RequestMeta,
) {
  const check = verifyFileLink(fileId, actor.id, exp, sig);
  if (check === "expired") throw new AppError(403, "link_expired", "Ce lien a expiré. Rechargez la page.");
  if (check !== "ok") throw new AppError(403, "invalid_link", "Lien invalide.");
  const file = await loadReadableFile(actor, fileId);
  await audit({
    actor,
    action: "file.accessed",
    targetType: "file",
    targetId: file.id,
    schoolId: file.teacher?.schoolId ?? null,
    metadata: { teacherId: file.teacherId, kind: file.kind, biometric: file.biometric },
    request,
  });
  return { file, stream: openDecrypted(file) };
}
