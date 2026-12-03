import { REQUIRED_FOR_HISTORICAL, REQUIRED_FOR_REAL } from "../../lib/upload-rules.ts";
import type { SessionUser } from "../auth/permissions.ts";
import { db } from "../db.ts";
import { pipelineData } from "../jobs/view.ts";
import { ALLOWED_UPLOADS, CONSENT_SCOPE_FOR_UPLOAD } from "./files.ts";
import { consentDto, fileDto, jobDto, teacherDto } from "./dto.ts";
import { getTeacherDetail, listTeachersForAdmin } from "./teachers.ts";

// View models for the admin pages and their JSON API twins.

export async function teacherDetailView(actor: SessionUser, teacherId: string) {
  const d = await getTeacherDetail(actor, teacherId);
  const files = d.files.map(fileDto);
  const consents = d.consents.map(consentDto);
  const active = consents.find((c) => c.status === "ACTIVE") ?? null;
  const required = d.teacher.kind === "REAL" ? REQUIRED_FOR_REAL : REQUIRED_FOR_HISTORICAL;
  const present = new Set(files.map((f) => f.kind));
  const runningJobs = d.jobs.filter((j) => j.status === "QUEUED" || j.status === "RUNNING").length;
  const account = d.teacher.userId
    ? await db.user.findUnique({ where: { id: d.teacher.userId }, select: { email: true, name: true } })
    : null;
  const pipeline = await pipelineData(d.teacher);
  const [voice, mannerVersions] = await Promise.all([
    db.voiceProfile.findFirst({
      where: { teacherId: d.teacher.id, status: "READY" },
      orderBy: { createdAt: "desc" },
      select: { kind: true, provider: true, providerVoiceId: true, createdAt: true },
    }),
    db.mannerProfile.findMany({
      where: { teacherId: d.teacher.id },
      select: { version: true, status: true, source: true },
    }),
  ]);

  return {
    teacher: teacherDto(d.teacher),
    school: d.school ? { id: d.school.id, name: d.school.name } : null,
    account,
    activeConsent: active,
    consents,
    files,
    jobs: d.jobs.map(jobDto),
    pipeline,
    classes: d.assignments.map((a) => a.classroom),
    voice: voice
      ? { kind: voice.kind, provider: voice.provider, voiceId: voice.providerVoiceId, chosenAt: voice.createdAt.toISOString() }
      : null,
    manners: {
      versions: mannerVersions.length,
      activeVersion: mannerVersions.find((m) => m.status === "ACTIVE")?.version ?? null,
      hasManual: mannerVersions.some((m) => m.source === "MANUAL"),
    },
    allowedUploads: ALLOWED_UPLOADS[d.teacher.kind],
    consentScopeForUpload: CONSENT_SCOPE_FOR_UPLOAD,
    readiness: {
      consentOk: d.teacher.kind === "HISTORICAL" || active !== null,
      missingFiles: required.filter((k) => !present.has(k)),
      runningJobs,
    },
    audit: d.auditTrail.map((a) => ({
      id: a.id,
      action: a.action,
      actorName: a.actor?.name ?? null,
      actorRole: a.actorRole,
      metadata: a.metadata,
      createdAt: a.createdAt.toISOString(),
    })),
  };
}

export type TeacherDetailView = Awaited<ReturnType<typeof teacherDetailView>>;

export async function teacherListView(actor: SessionUser) {
  const rows = await listTeachersForAdmin(actor);
  return rows.map((t) => ({
    ...teacherDto(t),
    schoolName: t.school?.name ?? null,
    hasActiveConsent: t.consents.length > 0,
    fileCount: t._count.files,
    jobCount: t._count.jobs,
  }));
}

export type TeacherListItem = Awaited<ReturnType<typeof teacherListView>>[number];
