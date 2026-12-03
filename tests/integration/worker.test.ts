import type { PgBoss } from "pg-boss";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { SessionUser } from "../../src/server/auth/permissions.ts";
import { db } from "../../src/server/db.ts";
import {
  JOB_SETTINGS,
  bossDispatcher,
  createBoss,
  setDispatcher,
  workerStatus,
} from "../../src/server/jobs/queue.ts";
import { reconcileJobs, startWorker, type WorkerHandle } from "../../src/server/jobs/worker.ts";
import { recordConsent } from "../../src/server/teachers/consent.ts";
import { requestGeneration } from "../../src/server/teachers/generation.ts";
import { createTeacher } from "../../src/server/teachers/teachers.ts";
import { IDENTITY, consentInput, makeSchool, makeUser, resetDatabase, upload } from "../helpers.ts";

// End to end through the real queue: the web side sends to pg-boss, the worker
// process (started here in-process) runs the jobs. Uses its own pg-boss schema
// in the test database.

const SCHEMA = "pgboss_test";
let worker: WorkerHandle | undefined;
let web: PgBoss | undefined;
let admin: SessionUser;

beforeAll(async () => {
  await resetDatabase();
  await db.$executeRawUnsafe(`DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE`);
  worker = await startWorker({
    schema: SCHEMA,
    pollingIntervalSeconds: 0.5,
    watchIntervalMs: 200,
    reconcileIntervalMs: 60_000,
  });
  web = await createBoss("web", SCHEMA);
  setDispatcher(bossDispatcher(async () => web as PgBoss));
  admin = await makeUser("SCHOOL_ADMIN", (await makeSchool()).id, "Nadia Benali");
});

afterAll(async () => {
  await worker?.stop();
  await web?.stop({ graceful: false });
  await db.$executeRawUnsafe(`DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE`);
});

const statusOf = async (teacherId: string) =>
  (await db.teacher.findUniqueOrThrow({ where: { id: teacherId } })).status;

describe("worker et file pg-boss", () => {
  it("exécute une génération demandée par l'application, puis répare un envoi manqué", async () => {
    expect(await workerStatus()).toMatchObject({ state: "up" });

    const teacher = await createTeacher(admin, IDENTITY);
    const doc = await upload(admin, teacher.id, "CONSENT_DOCUMENT", "consent.pdf");
    await recordConsent(admin, teacher.id, consentInput(doc.file.id));
    await upload(admin, teacher.id, "FACE_PHOTO", "face.png");
    await upload(admin, teacher.id, "BODY_PHOTO", "body.jpg");
    await upload(admin, teacher.id, "VOICE_SAMPLE", "voice-90s.wav");

    const jobs = await requestGeneration(admin, teacher.id);
    // Each row is in the queue under its own id.
    for (const job of jobs) {
      const queued = await web?.getJobById(JOB_SETTINGS[job.type].queue, job.queueJobId as string);
      expect(queued?.data).toEqual({ generationJobId: job.id });
    }
    await expect
      .poll(() => statusOf(teacher.id), { timeout: 30_000, interval: 250 })
      .toBe("REVIEW");
    const done = await db.generationJob.findMany({ where: { teacherId: teacher.id } });
    expect(done.every((j) => j.status === "SUCCEEDED")).toBe(true);

    // The queue was unreachable when a course was added: the row waits, the reconciler sends it.
    setDispatcher({
      send: async () => Promise.reject(new Error("file indisponible")),
      cancel: async () => undefined,
      workers: async () => null,
    });
    const course = await upload(admin, teacher.id, "COURSE_MATERIAL", "course.md");
    const docRow = await db.knowledgeDoc.findFirstOrThrow({ where: { fileId: course.file.id } });
    expect(docRow.status).toBe("PENDING");
    expect(await reconcileJobs(worker?.boss as PgBoss, 0)).toBe(1);
    await expect
      .poll(
        async () => (await db.knowledgeDoc.findUniqueOrThrow({ where: { id: docRow.id } })).status,
        { timeout: 20_000, interval: 250 },
      )
      .toBe("READY");
  });
});
