import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { GenerationJob } from "../../src/generated/prisma/client.ts";
import type { SessionUser } from "../../src/server/auth/permissions.ts";
import { createMockAvatarGenerator } from "../../src/server/ai/adapters/mock/avatar.ts";
import { AiError } from "../../src/server/ai/types.ts";
import { db } from "../../src/server/db.ts";
import { cancelJob, retryJob } from "../../src/server/jobs/admin.ts";
import { setDispatcher } from "../../src/server/jobs/queue.ts";
import { runGenerationJob } from "../../src/server/jobs/runner.ts";
import { activateManner } from "../../src/server/manners/service.ts";
import { listNotifications } from "../../src/server/notifications.ts";
import { blobStore } from "../../src/server/storage/blob-store.ts";
import { recordConsent, withdrawConsent } from "../../src/server/teachers/consent.ts";
import { requestGeneration } from "../../src/server/teachers/generation.ts";
import {
  publicationChecks,
  publishTeacher,
  unpublishTeacher,
} from "../../src/server/teachers/publication.ts";
import { createTeacher } from "../../src/server/teachers/teachers.ts";
import { chooseLibraryVoice } from "../../src/server/teachers/voice.ts";
import { info, registerTest, spyCloner } from "../ai-helpers.ts";
import {
  HISTORICAL_IDENTITY,
  IDENTITY,
  auditActions,
  consentInput,
  makeSchool,
  makeUser,
  rejection,
  resetDatabase,
  upload,
} from "../helpers.ts";
import { memoryQueue, type MemoryQueue } from "../queue-helpers.ts";

// P3 acceptance: the pipeline goes all the way to "published", with automatic
// retries, admin retry/cancel, notifications, and consent checked at each step.

let admin: SessionUser;
let schoolId: string;
let queue: MemoryQueue;
const PROVIDER_VARS = ["AVATAR_PROVIDER", "VOICE_CLONER_PROVIDER"];

beforeEach(async () => {
  await resetDatabase();
  schoolId = (await makeSchool()).id;
  admin = await makeUser("SCHOOL_ADMIN", schoolId, "Nadia Benali");
  queue = memoryQueue();
  setDispatcher(queue);
});

afterEach(() => {
  for (const name of PROVIDER_VARS) delete process.env[name];
});

async function readyTeacher(options: { video?: boolean } = {}) {
  const teacher = await createTeacher(admin, IDENTITY);
  const doc = await upload(admin, teacher.id, "CONSENT_DOCUMENT", "consent.pdf");
  await recordConsent(admin, teacher.id, consentInput(doc.file.id));
  await upload(admin, teacher.id, "FACE_PHOTO", "face.png");
  await upload(admin, teacher.id, "BODY_PHOTO", "body.jpg");
  await upload(admin, teacher.id, "VOICE_SAMPLE", "voice-90s.wav");
  const video =
    options.video === false ? null : await upload(admin, teacher.id, "TEACHING_VIDEO", "video.mp4");
  await upload(admin, teacher.id, "COURSE_MATERIAL", "course.md");
  return { teacher, video: video?.file ?? null };
}

const status = async (teacherId: string) =>
  (await db.teacher.findUniqueOrThrow({ where: { id: teacherId } })).status;
const jobOf = (jobs: GenerationJob[], type: GenerationJob["type"]) =>
  jobs.find((j) => j.type === type) as GenerationJob;

describe("pipeline de génération", () => {
  it("va de la demande à « publié » : avatar, voix, manières, cours indexé, vidéo supprimée", async () => {
    const { teacher, video } = await readyTeacher();
    const jobs = await requestGeneration(admin, teacher.id);

    // Sent to the queue with the row's id, retries per maxAttempts.
    expect(queue.sent).toHaveLength(4);
    for (const job of jobs) {
      expect(queue.sent).toContainEqual(
        expect.objectContaining({ id: job.id, queueJobId: job.queueJobId }),
      );
      expect(job.runId).toBe(jobs[0].runId);
    }
    expect(await status(teacher.id)).toBe("GENERATING");

    const rounds = await queue.drain();
    expect([...rounds[0].values()]).toEqual(["succeeded", "succeeded", "succeeded", "succeeded"]);
    expect(await status(teacher.id)).toBe("REVIEW");

    const done = await db.generationJob.findMany({ where: { teacherId: teacher.id } });
    expect(
      done.every((j) => j.status === "SUCCEEDED" && j.attempts === 1 && j.provider === "mock"),
    ).toBe(true);

    // Avatar: encrypted GLB, visible to students once published (not biometric).
    const asset = await db.avatarAsset.findFirstOrThrow({
      where: { teacherId: teacher.id },
      include: { file: true },
    });
    expect(asset.status).toBe("READY");
    expect(asset.file).toMatchObject({
      kind: "GENERATED_ASSET",
      mimeType: "model/gltf-binary",
      biometric: false,
    });
    expect(await blobStore().exists(asset.file?.storageKey as string)).toBe(true);

    // Voice clone and a draft manner profile with its warnings and confidence.
    expect(await db.voiceProfile.findFirst({ where: { teacherId: teacher.id } })).toMatchObject({
      status: "READY",
      kind: "CLONED",
    });
    const manner = await db.mannerProfile.findFirstOrThrow({ where: { teacherId: teacher.id } });
    expect(manner).toMatchObject({
      version: 1,
      status: "DRAFT",
      source: "EXTRACTED",
      jobId: jobOf(done, "MANNER_EXTRACTION").id,
    });
    expect(manner.warnings.length).toBeGreaterThan(0);

    // Course indexed with its embedding space.
    const doc = await db.knowledgeDoc.findFirstOrThrow({ where: { teacherId: teacher.id } });
    expect(doc.status).toBe("READY");
    expect(doc.chunkCount).toBeGreaterThan(0);
    const chunks = await db.$queryRaw<{ n: bigint; dims: number }[]>`
      SELECT count(*) AS n, max(vector_dims(embedding)) AS dims FROM "knowledge_chunks" WHERE "teacherId" = ${teacher.id}`;
    expect(Number(chunks[0].n)).toBe(doc.chunkCount);
    expect(chunks[0].dims).toBeGreaterThan(0);

    // The raw video is gone (row and ciphertext) once the profile is extracted.
    expect(await db.storedFile.findUnique({ where: { id: video?.id as string } })).toBeNull();
    expect(await blobStore().exists(video?.storageKey as string)).toBe(false);
    expect(jobOf(done, "MANNER_EXTRACTION").output).toMatchObject({ videoDeleted: true });

    // The requester is notified; the journal tells the story.
    const inbox = await listNotifications(admin);
    expect(inbox.unread).toBe(1);
    expect(inbox.items[0]).toMatchObject({
      kind: "generation.ready",
      href: `/admin/professeurs/${teacher.id}`,
    });
    expect(inbox.items[0].body).toMatch(/Avatar, voix et manières/);
    expect(await auditActions(teacher.id)).toEqual(
      expect.arrayContaining(["generation.requested", "file.purged", "generation.completed"]),
    );

    // Publication needs a validated manner profile.
    const refused = await rejection(publishTeacher(admin, teacher.id));
    expect(refused).toMatchObject({ status: 409, code: "not_ready" });
    expect(
      (
        await publicationChecks(await db.teacher.findUniqueOrThrow({ where: { id: teacher.id } }))
      ).find((c) => !c.ok)?.code,
    ).toBe("manners");
    await activateManner(admin, teacher.id, manner.id);
    const published = await publishTeacher(admin, teacher.id);
    expect(published).toMatchObject({ status: "PUBLISHED" });
    expect(published.publishedAt).toBeInstanceOf(Date);

    // Published: a new generation would replace what students see.
    expect((await rejection(requestGeneration(admin, teacher.id))).code).toBe("generation_refused");
    await unpublishTeacher(admin, teacher.id);
    expect(await status(teacher.id)).toBe("REVIEW");
    expect(await auditActions(teacher.id)).toEqual(
      expect.arrayContaining(["teacher.published", "teacher.unpublished"]),
    );
  });

  it("garde la vidéo si DELETE_RAW_VIDEO_AFTER_EXTRACTION=false", async () => {
    process.env.DELETE_RAW_VIDEO_AFTER_EXTRACTION = "false";
    const { resetEnvCache } = await import("../../src/server/env.ts");
    resetEnvCache();
    try {
      const { teacher, video } = await readyTeacher();
      await requestGeneration(admin, teacher.id);
      await queue.drain();
      expect(await db.storedFile.findUnique({ where: { id: video?.id as string } })).not.toBeNull();
    } finally {
      delete process.env.DELETE_RAW_VIDEO_AFTER_EXTRACTION;
      resetEnvCache();
    }
  });

  it("reprend automatiquement après une erreur passagère du fournisseur", async () => {
    let calls = 0;
    const mock = createMockAvatarGenerator({ delayMs: 0 });
    process.env.AVATAR_PROVIDER = registerTest("avatar", "flaky-avatar", () => ({
      info: () => info("flaky-avatar"),
      generate: async (request, options) => {
        calls += 1;
        if (calls === 1) throw new AiError("unavailable", "Service saturé, réessayez.");
        return mock.generate(request, options);
      },
    }));
    const { teacher } = await readyTeacher();
    const jobs = await requestGeneration(admin, teacher.id);
    const avatarJob = jobOf(jobs, "AVATAR_GENERATION");

    const rounds = await queue.drain();
    expect(rounds[0].get(avatarJob.id)).toBe("retry");
    expect(rounds[1].get(avatarJob.id)).toBe("succeeded");
    expect(await db.generationJob.findUniqueOrThrow({ where: { id: avatarJob.id } })).toMatchObject(
      {
        status: "SUCCEEDED",
        attempts: 2,
        error: null,
        provider: "flaky-avatar",
      },
    );
    expect(await status(teacher.id)).toBe("REVIEW");
  });

  it("passe en échec après une erreur définitive, puis l'admin relance", async () => {
    let broken = true;
    const mock = createMockAvatarGenerator({ delayMs: 0 });
    process.env.AVATAR_PROVIDER = registerTest("avatar", "picky-avatar", () => ({
      info: () => info("picky-avatar"),
      generate: async (request, options) => {
        if (broken) throw new AiError("invalid_input", "Visage non détecté sur la photo.");
        return mock.generate(request, options);
      },
    }));
    const { teacher } = await readyTeacher();
    const jobs = await requestGeneration(admin, teacher.id);
    const avatarJob = jobOf(jobs, "AVATAR_GENERATION");

    await queue.drain();
    expect(await db.generationJob.findUniqueOrThrow({ where: { id: avatarJob.id } })).toMatchObject(
      {
        status: "FAILED",
        attempts: 1,
        error: "Visage non détecté sur la photo.",
      },
    );
    expect(await status(teacher.id)).toBe("FAILED");
    expect((await listNotifications(admin)).items[0]).toMatchObject({
      kind: "generation.failed",
      tone: "danger",
    });

    // Only a finished job can be retried; the retry gets fresh attempts and a new queue id.
    const other = jobOf(jobs, "VOICE_CLONING");
    expect((await rejection(cancelJob(admin, other.id))).code).toBe("job_not_running");
    broken = false;
    const retried = await retryJob(admin, avatarJob.id);
    expect(retried).toMatchObject({ status: "QUEUED", attempts: 0, error: null });
    expect(retried.queueJobId).not.toBe(avatarJob.queueJobId);
    expect(await status(teacher.id)).toBe("GENERATING");
    expect((await rejection(retryJob(admin, avatarJob.id))).code).toBe("job_not_retryable");

    await queue.drain();
    expect(await status(teacher.id)).toBe("REVIEW");
    expect(await auditActions(teacher.id)).toEqual(
      expect.arrayContaining(["generation.failed", "job.retried", "generation.completed"]),
    );
  });

  it("annule un traitement en cours : il s'arrête et le professeur revient en brouillon", async () => {
    let started = false;
    process.env.AVATAR_PROVIDER = registerTest("avatar", "slow-avatar", () => ({
      info: () => info("slow-avatar"),
      generate: (_request, options) =>
        new Promise((_resolve, reject) => {
          started = true;
          options?.signal?.addEventListener("abort", () =>
            reject(new AiError("aborted", "Arrêté.")),
          );
        }),
    }));
    const { teacher } = await readyTeacher();
    const jobs = await requestGeneration(admin, teacher.id);
    const avatarJob = jobOf(jobs, "AVATAR_GENERATION");

    const run = runGenerationJob(avatarJob.id, { watchIntervalMs: 20 });
    await expect.poll(() => started, { timeout: 5000 }).toBe(true);
    await cancelJob(admin, avatarJob.id);
    expect(await run).toBe("cancelled");
    expect(queue.cancelled.map((c) => c.id)).toEqual([avatarJob.id]);

    // The rest of the run finishes; a cancelled essential step sends the teacher back to draft.
    queue.pending = queue.pending.filter((p) => p.id !== avatarJob.id);
    await queue.drain();
    expect(await db.generationJob.findUniqueOrThrow({ where: { id: avatarJob.id } })).toMatchObject(
      { status: "CANCELLED" },
    );
    expect(await db.avatarAsset.count({ where: { teacherId: teacher.id } })).toBe(0);
    expect(await status(teacher.id)).toBe("DRAFT");
    expect((await listNotifications(admin)).items[0]).toMatchObject({
      kind: "generation.cancelled",
    });
    expect(await auditActions(teacher.id)).toEqual(
      expect.arrayContaining(["job.cancelled", "generation.cancelled"]),
    );
  });

  it("jette le résultat d'un traitement si le consentement est retiré pendant son exécution", async () => {
    const deleted = spyCloner("spy-cloner");
    const real = (await import("../../src/server/ai/registry.ts")).adapterFor(
      "voiceCloner",
      "spy-cloner",
    );
    let teacherId = "";
    process.env.VOICE_CLONER_PROVIDER = registerTest("voiceCloner", "withdrawing-cloner", () => ({
      info: () => info("withdrawing-cloner"),
      clone: async () => {
        // The teacher withdraws consent while the provider is cloning.
        await withdrawConsent(admin, teacherId, { confirmName: IDENTITY.displayName });
        return { voiceId: "voice-new", warnings: [] };
      },
      deleteVoice: (voiceId) => real.deleteVoice(voiceId),
    }));
    const { teacher } = await readyTeacher();
    teacherId = teacher.id;
    const jobs = await requestGeneration(admin, teacher.id);
    const voiceJob = jobOf(jobs, "VOICE_CLONING");

    // A slow watcher: the commit's own consent check is what stops the result here.
    expect(await runGenerationJob(voiceJob.id, { watchIntervalMs: 60_000 })).toBe("cancelled");
    expect(deleted).toEqual(["voice-new"]);
    expect(await db.voiceProfile.count()).toBe(0);
    expect(await status(teacher.id)).toBe("CONSENT_WITHDRAWN");
    // The other queued jobs were cancelled with the withdrawal and taken out of the queue.
    expect(queue.cancelled.map((c) => c.type).sort()).toEqual(
      ["AVATAR_GENERATION", "KNOWLEDGE_INDEXING", "MANNER_EXTRACTION", "VOICE_CLONING"].sort(),
    );
    expect((await rejection(retryJob(admin, voiceJob.id))).code).toBe("consent_withdrawn");
  });

  it("refuse un traitement dont le consentement ne couvre plus la portée", async () => {
    const { teacher } = await readyTeacher({ video: false });
    const jobs = await requestGeneration(admin, teacher.id);
    // Consent replaced by one without VOICE (out of band, e.g. direct database fix).
    await db.consentRecord.updateMany({
      where: { teacherId: teacher.id },
      data: { scopes: ["FACE", "MANNERS"] },
    });
    await queue.drain();
    const voice = await db.generationJob.findUniqueOrThrow({
      where: { id: jobOf(jobs, "VOICE_CLONING").id },
    });
    expect(voice).toMatchObject({ status: "FAILED", attempts: 0 });
    expect(voice.error).toMatch(/ne couvre pas : Voix/);
    expect(await status(teacher.id)).toBe("FAILED");
  });

  it("indexe un support ajouté après la génération sans relancer le reste", async () => {
    const { teacher } = await readyTeacher({ video: false });
    await requestGeneration(admin, teacher.id);
    await queue.drain();
    queue.sent.length = 0;

    const added = await upload(admin, teacher.id, "COURSE_MATERIAL", "course.md");
    expect(queue.sent).toHaveLength(1);
    expect(queue.sent[0]).toMatchObject({ type: "KNOWLEDGE_INDEXING" });
    const job = await db.generationJob.findUniqueOrThrow({ where: { id: queue.sent[0].id } });
    expect(job.runId).toBeNull();
    await queue.drain();
    expect(
      await db.knowledgeDoc.findFirstOrThrow({ where: { fileId: added.file.id } }),
    ).toMatchObject({ status: "READY" });
    expect(await status(teacher.id)).toBe("REVIEW");
  });

  it("une figure historique se génère sans voix clonée ni consentement", async () => {
    const teacher = await createTeacher(admin, HISTORICAL_IDENTITY);
    await upload(admin, teacher.id, "REFERENCE_PORTRAIT", "face.png");
    const jobs = await requestGeneration(admin, teacher.id);
    expect(jobs.map((j) => j.type).sort()).toEqual(["AVATAR_GENERATION", "MANNER_EXTRACTION"]);
    await queue.drain();
    expect(await status(teacher.id)).toBe("REVIEW");
    const manner = await db.mannerProfile.findFirstOrThrow({ where: { teacherId: teacher.id } });
    expect(manner.source).toBe("GENERATED");
    expect((await listNotifications(admin)).items[0].body).toMatch(
      /^Avatar et manières sont générés/,
    );

    await activateManner(admin, teacher.id, manner.id);
    // P5: a historical figure speaks with a voice chosen in the library.
    expect((await rejection(publishTeacher(admin, teacher.id))).code).toBe("not_ready");
    await chooseLibraryVoice(admin, teacher.id, { voiceId: "mock-grave" });
    expect(await publishTeacher(admin, teacher.id)).toMatchObject({ status: "PUBLISHED" });
  });
});
