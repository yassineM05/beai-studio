import type { Teacher } from "../../generated/prisma/client.ts";
import type { SessionUser } from "../auth/permissions.ts";
import { db } from "../db.ts";
import { loadManagedTeacher } from "../teachers/access.ts";
import { jobDto } from "../teachers/dto.ts";
import { publicationChecks } from "../teachers/publication.ts";
import { workerStatus } from "./queue.ts";

// What the admin sees of the pipeline: jobs, what they produced, whether the
// worker is running, and what still blocks publication. Polled while jobs run.

export async function pipelineData(teacher: Teacher) {
  const [jobs, avatar, voice, manners, docs, checks, worker] = await Promise.all([
    db.generationJob.findMany({ where: { teacherId: teacher.id }, orderBy: { createdAt: "desc" }, take: 50 }),
    db.avatarAsset.findFirst({ where: { teacherId: teacher.id }, orderBy: { createdAt: "desc" } }),
    db.voiceProfile.findFirst({ where: { teacherId: teacher.id }, orderBy: { createdAt: "desc" } }),
    db.mannerProfile.findMany({
      where: { teacherId: teacher.id },
      orderBy: { version: "desc" },
      select: { id: true, version: true, status: true, source: true, createdAt: true },
    }),
    db.knowledgeDoc.findMany({ where: { teacherId: teacher.id }, orderBy: { createdAt: "asc" } }),
    publicationChecks(teacher),
    workerStatus(),
  ]);
  const active = manners.find((m) => m.status === "ACTIVE") ?? null;
  const draft = manners.find((m) => m.status === "DRAFT") ?? null;
  return {
    teacherStatus: teacher.status,
    jobs: jobs.map(jobDto),
    avatar: avatar
      ? {
          status: avatar.status,
          fileId: avatar.fileId,
          provider: `${avatar.provider} ${avatar.providerVersion}`,
          createdAt: avatar.createdAt.toISOString(),
        }
      : null,
    voice: voice
      ? {
          kind: voice.kind,
          status: voice.status,
          provider: `${voice.provider} ${voice.providerVersion}`,
          createdAt: voice.createdAt.toISOString(),
        }
      : null,
    manners: {
      versions: manners.length,
      active: active ? { version: active.version, source: active.source } : null,
      draft: draft ? { version: draft.version, source: draft.source } : null,
    },
    docs: docs.map((d) => ({ id: d.id, title: d.title, status: d.status, chunkCount: d.chunkCount, error: d.error })),
    checks,
    canPublish: teacher.status !== "PUBLISHED" && checks.every((c) => c.ok),
    worker,
  };
}

export type PipelineView = Awaited<ReturnType<typeof pipelineData>>;

export async function pipelineView(actor: SessionUser, teacherId: string): Promise<PipelineView> {
  return pipelineData(await loadManagedTeacher(actor, teacherId));
}
