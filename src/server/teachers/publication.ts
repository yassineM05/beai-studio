import type { Teacher } from "../../generated/prisma/client.ts";
import { audit, type RequestMeta } from "../audit.ts";
import type { SessionUser } from "../auth/permissions.ts";
import { db, type Tx } from "../db.ts";
import { conflict } from "../errors.ts";
import { activeConsent, loadManagedTeacher, lockTeacher } from "./access.ts";

// An avatar reaches students only once an admin has reviewed the generated
// result and validated the manner profile. These checks run again, under the
// teacher lock, when publishing.

export type PublicationCheck = { code: string; label: string; ok: boolean; hint?: string };

export async function publicationChecks(teacher: Teacher, client: Tx | typeof db = db): Promise<PublicationCheck[]> {
  const [avatar, voice, manners, consent] = await Promise.all([
    client.avatarAsset.findFirst({ where: { teacherId: teacher.id, status: "READY" }, select: { id: true } }),
    client.voiceProfile.findFirst({ where: { teacherId: teacher.id, status: "READY" }, select: { id: true } }),
    client.mannerProfile.findFirst({ where: { teacherId: teacher.id, status: "ACTIVE" }, select: { version: true } }),
    teacher.kind === "REAL" ? activeConsent(teacher.id, client) : null,
  ]);
  const checks: PublicationCheck[] = [];
  if (teacher.kind === "REAL") {
    checks.push({
      code: "consent",
      label: "Consentement actif",
      ok: consent !== null,
      hint: "Enregistrez le consentement signé.",
    });
  }
  checks.push(
    {
      code: "generated",
      label: "Génération terminée",
      ok: teacher.status === "REVIEW" || teacher.status === "PUBLISHED",
      hint:
        teacher.status === "GENERATING"
          ? "Attendez la fin des traitements."
          : teacher.status === "FAILED"
            ? "Relancez les traitements en échec."
            : "Lancez la génération.",
    },
    { code: "avatar", label: "Avatar 3D prêt", ok: avatar !== null, hint: "L'avatar n'a pas été généré." },
  );
  if (teacher.kind === "REAL") {
    checks.push({ code: "voice", label: "Voix clonée prête", ok: voice !== null, hint: "La voix n'a pas été clonée." });
  } else {
    checks.push({
      code: "voice",
      label: "Voix choisie dans la bibliothèque",
      ok: voice !== null,
      hint: "Choisissez une voix de synthèse dans la bibliothèque.",
    });
  }
  checks.push({
    code: "manners",
    label: manners ? `Profil de manières validé (v${manners.version})` : "Profil de manières validé",
    ok: manners !== null,
    hint: "Relisez le profil de manières et validez-le.",
  });
  return checks;
}

export async function publishTeacher(actor: SessionUser, teacherId: string, request?: RequestMeta) {
  await loadManagedTeacher(actor, teacherId);
  return db.$transaction(async (tx) => {
    await lockTeacher(tx, teacherId);
    const teacher = await tx.teacher.findUniqueOrThrow({ where: { id: teacherId } });
    if (teacher.status === "PUBLISHED") return teacher;
    const missing = (await publicationChecks(teacher, tx)).filter((c) => !c.ok);
    if (missing.length) {
      throw conflict(
        "not_ready",
        `Publication impossible : ${missing.map((c) => c.hint ?? c.label).join(" ")}`,
        missing,
      );
    }
    const published = await tx.teacher.update({
      where: { id: teacherId },
      data: { status: "PUBLISHED", publishedAt: new Date() },
    });
    await audit(
      {
        actor,
        action: "teacher.published",
        targetType: "teacher",
        targetId: teacherId,
        schoolId: teacher.schoolId,
        metadata: { teacherId },
        request,
      },
      tx,
    );
    return published;
  });
}

/** Hides the avatar from students again (back to review). */
export async function unpublishTeacher(actor: SessionUser, teacherId: string, request?: RequestMeta) {
  await loadManagedTeacher(actor, teacherId);
  return db.$transaction(async (tx) => {
    await lockTeacher(tx, teacherId);
    const teacher = await tx.teacher.findUniqueOrThrow({ where: { id: teacherId } });
    if (teacher.status !== "PUBLISHED") {
      throw conflict("not_published", "Cet avatar n'est pas publié.");
    }
    const updated = await tx.teacher.update({
      where: { id: teacherId },
      data: { status: "REVIEW", publishedAt: null },
    });
    await audit(
      {
        actor,
        action: "teacher.unpublished",
        targetType: "teacher",
        targetId: teacherId,
        schoolId: teacher.schoolId,
        metadata: { teacherId },
        request,
      },
      tx,
    );
    return updated;
  });
}
