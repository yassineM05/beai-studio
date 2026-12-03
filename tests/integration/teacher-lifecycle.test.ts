import { beforeEach, describe, expect, it } from "vitest";
import type { SessionUser } from "../../src/server/auth/permissions.ts";
import { db } from "../../src/server/db.ts";
import { blobStore } from "../../src/server/storage/blob-store.ts";
import { recordConsent, withdrawConsent } from "../../src/server/teachers/consent.ts";
import { deleteTeacherFile } from "../../src/server/teachers/files.ts";
import { requestGeneration } from "../../src/server/teachers/generation.ts";
import { createTeacher } from "../../src/server/teachers/teachers.ts";
import {
  IDENTITY,
  auditActions,
  consentInput,
  makeSchool,
  makeUser,
  rejection,
  resetDatabase,
  upload,
} from "../helpers.ts";
import { spyCloner } from "../ai-helpers.ts";

// P1 acceptance: an admin creates a teacher with all their files; without
// consent, generation is refused; withdrawing consent deletes everything.

let admin: SessionUser;
let schoolId: string;

beforeEach(async () => {
  await resetDatabase();
  schoolId = (await makeSchool()).id;
  admin = await makeUser("SCHOOL_ADMIN", schoolId, "Nadia Benali");
});

async function teacherWithConsent() {
  const teacher = await createTeacher(admin, IDENTITY);
  const doc = await upload(admin, teacher.id, "CONSENT_DOCUMENT", "consent.pdf");
  const consent = await recordConsent(admin, teacher.id, consentInput(doc.file.id));
  return { teacher, doc: doc.file, consent };
}

describe("création d'un professeur et consentement", () => {
  it("refuse toute donnée biométrique tant que le consentement n'est pas enregistré", async () => {
    const teacher = await createTeacher(admin, IDENTITY);
    expect(teacher).toMatchObject({ kind: "REAL", status: "DRAFT", schoolId });

    for (const [kind, file] of [
      ["FACE_PHOTO", "face.png"],
      ["BODY_PHOTO", "body.jpg"],
      ["VOICE_SAMPLE", "voice.wav"],
      ["TEACHING_VIDEO", "video.mp4"],
      ["COURSE_MATERIAL", "course.md"],
    ] as const) {
      const error = await rejection(upload(admin, teacher.id, kind, file));
      expect(error).toMatchObject({ status: 409, code: "consent_required" });
    }
    expect(await db.storedFile.count()).toBe(0);

    const actions = await auditActions(teacher.id);
    expect(actions.filter((a) => a === "file.rejected")).toHaveLength(5);
  });

  it("accepte le document de consentement avant le consentement lui-même", async () => {
    const teacher = await createTeacher(admin, IDENTITY);
    const { file } = await upload(admin, teacher.id, "CONSENT_DOCUMENT", "consent.pdf");
    expect(file).toMatchObject({ kind: "CONSENT_DOCUMENT", mimeType: "application/pdf", biometric: false });
  });

  it("exige les autorisations visage, voix et manières", async () => {
    const teacher = await createTeacher(admin, IDENTITY);
    const { file } = await upload(admin, teacher.id, "CONSENT_DOCUMENT", "consent.pdf");
    await expect(recordConsent(admin, teacher.id, consentInput(file.id, ["FACE", "VOICE"]))).rejects.toThrow();
    await expect(
      recordConsent(admin, teacher.id, { ...consentInput(file.id), attestation: false }),
    ).rejects.toThrow();
    expect(await db.consentRecord.count()).toBe(0);
  });

  it("refuse la vidéo si le consentement ne la couvre pas", async () => {
    const teacher = await createTeacher(admin, IDENTITY);
    const { file } = await upload(admin, teacher.id, "CONSENT_DOCUMENT", "consent.pdf");
    await recordConsent(admin, teacher.id, consentInput(file.id, ["FACE", "VOICE", "MANNERS"]));
    const error = await rejection(upload(admin, teacher.id, "TEACHING_VIDEO", "video.mp4"));
    expect(error).toMatchObject({ status: 409, code: "consent_scope" });
  });

  it("un admin crée un professeur avec tous ses fichiers, chiffrés", async () => {
    const { teacher, doc } = await teacherWithConsent();

    const face = await upload(admin, teacher.id, "FACE_PHOTO", "face.png");
    const body = await upload(admin, teacher.id, "BODY_PHOTO", "body.jpg");
    const voice = await upload(admin, teacher.id, "VOICE_SAMPLE", "voice.wav");
    const video = await upload(admin, teacher.id, "TEACHING_VIDEO", "video.mp4");
    const course = await upload(admin, teacher.id, "COURSE_MATERIAL", "course.md");

    expect(face.file).toMatchObject({ biometric: true, width: 600, height: 800 });
    expect(body.file).toMatchObject({ biometric: true, mimeType: "image/jpeg" });
    expect(voice.file.durationMs).toBeGreaterThan(44_000);
    expect(voice.warnings).toHaveLength(1); // 45 s < 1 min recommandée
    expect(video.file.durationMs).toBeGreaterThan(185_000);
    expect(course.file).toMatchObject({ biometric: false, mimeType: "text/markdown" });
    expect(await db.knowledgeDoc.count({ where: { teacherId: teacher.id, fileId: course.file.id } })).toBe(1);

    const files = await db.storedFile.findMany({ where: { teacherId: teacher.id } });
    expect(files).toHaveLength(6);
    for (const f of files) {
      expect(await blobStore().exists(f.storageKey)).toBe(true);
      expect(f.wrappedKey).toBeTruthy();
      expect(f.sha256).toMatch(/^[0-9a-f]{64}$/);
    }
    expect(files.find((f) => f.id === doc.id)?.kind).toBe("CONSENT_DOCUMENT");

    // Une nouvelle photo remplace l'ancienne, y compris le chiffré.
    const face2 = await upload(admin, teacher.id, "FACE_PHOTO", "face.png");
    expect(await db.storedFile.findUnique({ where: { id: face.file.id } })).toBeNull();
    expect(await blobStore().exists(face.file.storageKey)).toBe(false);
    expect(await blobStore().exists(face2.file.storageKey)).toBe(true);

    // Un fichier refusé est journalisé, rien n'est stocké.
    const tiny = await rejection(upload(admin, teacher.id, "FACE_PHOTO", "tiny.png"));
    expect(tiny.code).toBe("too_small");
    expect(await db.storedFile.count({ where: { teacherId: teacher.id } })).toBe(6);

    const actions = await auditActions(teacher.id);
    expect(actions).toContain("teacher.created");
    expect(actions).toContain("consent.recorded");
    expect(actions.filter((a) => a === "file.uploaded")).toHaveLength(7);
    expect(actions).toContain("file.rejected");
  });

  it("le document prouvant un consentement ne peut pas être supprimé", async () => {
    const { doc } = await teacherWithConsent();
    const error = await rejection(deleteTeacherFile(admin, doc.id));
    expect(error).toMatchObject({ status: 409, code: "consent_document" });
  });
});

describe("génération", () => {
  it("sans consentement, la génération est refusée et journalisée", async () => {
    const teacher = await createTeacher(admin, IDENTITY);
    const error = await rejection(requestGeneration(admin, teacher.id));
    expect(error).toMatchObject({ status: 409, code: "generation_refused" });
    const problems = (error as { details?: { code: string }[] }).details ?? [];
    expect(problems.map((p) => p.code)).toContain("consent_required");

    expect(await db.generationJob.count()).toBe(0);
    expect((await db.teacher.findUniqueOrThrow({ where: { id: teacher.id } })).status).toBe("DRAFT");
    const refusal = await db.auditLog.findFirst({ where: { action: "generation.refused", targetId: teacher.id } });
    expect(refusal?.actorId).toBe(admin.id);
  });

  it("avec consentement mais sans les fichiers requis, la génération est refusée", async () => {
    const { teacher } = await teacherWithConsent();
    await upload(admin, teacher.id, "FACE_PHOTO", "face.png");
    const error = await rejection(requestGeneration(admin, teacher.id));
    const problems = (error as { details?: { code: string }[] }).details ?? [];
    expect(problems.map((p) => p.code)).toEqual(["missing_file", "missing_file"]);
  });

  it("avec consentement et fichiers, crée les tâches sans copier les données", async () => {
    const { teacher } = await teacherWithConsent();
    await upload(admin, teacher.id, "FACE_PHOTO", "face.png");
    await upload(admin, teacher.id, "BODY_PHOTO", "body.jpg");
    await upload(admin, teacher.id, "VOICE_SAMPLE", "voice-90s.wav");
    await upload(admin, teacher.id, "COURSE_MATERIAL", "course.md");

    const jobs = await requestGeneration(admin, teacher.id);
    expect(jobs.map((j) => j.type).sort()).toEqual(
      ["AVATAR_GENERATION", "KNOWLEDGE_INDEXING", "MANNER_EXTRACTION", "VOICE_CLONING"].sort(),
    );
    for (const job of jobs) {
      expect(JSON.stringify(job.input)).not.toMatch(/wrappedKey|storageKey|base64/);
    }
    expect((await db.teacher.findUniqueOrThrow({ where: { id: teacher.id } })).status).toBe("GENERATING");

    const again = await rejection(requestGeneration(admin, teacher.id));
    expect(again.code).toBe("generation_running");
  });
});

describe("retrait du consentement", () => {
  it("supprime tout ce qui vient de la personne et garde la preuve", async () => {
    const { teacher, doc, consent } = await teacherWithConsent();
    const uploads = [
      await upload(admin, teacher.id, "FACE_PHOTO", "face.png"),
      await upload(admin, teacher.id, "BODY_PHOTO", "body.jpg"),
      await upload(admin, teacher.id, "VOICE_SAMPLE", "voice-90s.wav"),
      await upload(admin, teacher.id, "TEACHING_VIDEO", "video.mp4"),
      await upload(admin, teacher.id, "COURSE_MATERIAL", "course.md"),
    ];
    await requestGeneration(admin, teacher.id);

    // What generation (P3) and conversations (P4) will produce.
    const student = await makeUser("STUDENT", schoolId, "Léa Dubois");
    const classroom = await db.classroom.create({ data: { schoolId, name: "2nde B", level: "Seconde", joinCode: "TESTCODE" } });
    await db.teacherAssignment.create({ data: { teacherId: teacher.id, classroomId: classroom.id } });
    await db.avatarAsset.create({ data: { teacherId: teacher.id, provider: "mock", providerVersion: "1" } });
    // The voice was cloned by "test-cloner": withdrawal must delete it there.
    const deletedVoices = spyCloner("test-cloner");
    await db.voiceProfile.create({
      data: { teacherId: teacher.id, kind: "CLONED", provider: "test-cloner", providerVersion: "1", providerVoiceId: "voice-123" },
    });
    await db.mannerProfile.create({
      data: { teacherId: teacher.id, version: 1, schemaVersion: "1", source: "EXTRACTED", data: { tics: ["Bon,"] } },
    });
    const conversation = await db.conversation.create({ data: { studentId: student.id, teacherId: teacher.id } });
    await db.message.create({ data: { conversationId: conversation.id, role: "STUDENT", text: "Bonjour" } });

    const wrongName = await rejection(withdrawConsent(admin, teacher.id, { confirmName: "Claire Dupont" }));
    expect(wrongName.code).toBe("confirm_mismatch");

    const report = await withdrawConsent(admin, teacher.id, { confirmName: "claire  martin", reason: "Demande du professeur" });
    expect(report).toMatchObject({
      files: 5,
      avatarAssets: 1,
      voiceProfiles: 1,
      mannerProfiles: 1,
      knowledgeDocs: 1,
      conversations: 1,
      cancelledJobs: 4,
      providerVoices: [{ provider: "test-cloner", providerVoiceId: "voice-123" }],
      providerVoiceFailures: 0,
      storageFailures: 0,
    });
    expect(deletedVoices).toEqual(["voice-123"]);

    // Gone: raw files (rows and ciphertext) and everything derived.
    for (const u of uploads) {
      expect(await db.storedFile.findUnique({ where: { id: u.file.id } })).toBeNull();
      expect(await blobStore().exists(u.file.storageKey)).toBe(false);
    }
    expect(await db.avatarAsset.count()).toBe(0);
    expect(await db.voiceProfile.count()).toBe(0);
    expect(await db.mannerProfile.count()).toBe(0);
    expect(await db.knowledgeDoc.count()).toBe(0);
    expect(await db.conversation.count()).toBe(0);
    expect(await db.message.count()).toBe(0);
    expect(await db.teacherAssignment.count()).toBe(0);
    const jobs = await db.generationJob.findMany({ where: { teacherId: teacher.id } });
    expect(jobs.every((j) => j.status === "CANCELLED" && j.input === null && j.output === null)).toBe(true);

    // Kept: the teacher row, the consent record and its signed document, the audit trail.
    const after = await db.teacher.findUniqueOrThrow({ where: { id: teacher.id } });
    expect(after).toMatchObject({ status: "CONSENT_WITHDRAWN", publishedAt: null });
    expect(after.withdrawnAt).toBeInstanceOf(Date);
    const record = await db.consentRecord.findUniqueOrThrow({ where: { id: consent.id } });
    expect(record).toMatchObject({ status: "WITHDRAWN", withdrawnById: admin.id, withdrawalReason: "Demande du professeur" });
    expect(await blobStore().exists(doc.storageKey)).toBe(true);
    expect(await db.storedFile.count({ where: { teacherId: teacher.id } })).toBe(1);

    const actions = await auditActions(teacher.id);
    expect(actions).toContain("consent.withdrawn");
    expect(actions).toContain("teacher.purged");
    expect(actions).toContain("voice.provider_deleted");
    expect(actions).toContain("generation.requested");

    // Afterwards: no new biometric data, no generation, no second withdrawal.
    expect((await rejection(upload(admin, teacher.id, "FACE_PHOTO", "face.png"))).code).toBe("consent_withdrawn");
    const refused = await rejection(requestGeneration(admin, teacher.id));
    expect(refused.code).toBe("generation_refused");
    expect((await rejection(withdrawConsent(admin, teacher.id, { confirmName: "Claire Martin" }))).code).toBe(
      "no_active_consent",
    );
  });

  it("signale la voix restée chez le fournisseur si sa suppression échoue", async () => {
    const { teacher } = await teacherWithConsent();
    spyCloner("down-cloner", { fail: true });
    await db.voiceProfile.create({
      data: { teacherId: teacher.id, kind: "CLONED", provider: "down-cloner", providerVersion: "1", providerVoiceId: "voice-9" },
    });

    const report = await withdrawConsent(admin, teacher.id, { confirmName: "Claire Martin" });
    // The withdrawal itself succeeds: local data is gone, the failure is recorded.
    expect(report).toMatchObject({ voiceProfiles: 1, providerVoiceFailures: 1 });
    expect(await db.voiceProfile.count()).toBe(0);
    const log = await db.auditLog.findFirstOrThrow({ where: { action: "voice.provider_deleted" } });
    expect(log.metadata).toMatchObject({
      deleted: 0,
      failed: 1,
      failures: [{ provider: "down-cloner", providerVoiceId: "voice-9" }],
    });
  });

  it("le professeur peut retirer lui-même son consentement, puis en signer un nouveau", async () => {
    const { teacher } = await teacherWithConsent();
    const self = await makeUser("TEACHER", schoolId, "Claire Martin");
    await db.teacher.update({ where: { id: teacher.id }, data: { userId: self.id } });
    await upload(admin, teacher.id, "FACE_PHOTO", "face.png");

    const report = await withdrawConsent(self, teacher.id, { confirmName: "Claire Martin" });
    expect(report.files).toBe(1);
    const log = await db.auditLog.findFirstOrThrow({ where: { action: "consent.withdrawn" } });
    expect(log.metadata).toMatchObject({ bySelf: true });

    // A new consent needs a new signed document.
    const old = await db.storedFile.findFirstOrThrow({ where: { teacherId: teacher.id, kind: "CONSENT_DOCUMENT" } });
    expect((await rejection(recordConsent(admin, teacher.id, consentInput(old.id)))).code).toBe("document_used");
    const fresh = await upload(admin, teacher.id, "CONSENT_DOCUMENT", "consent.pdf");
    await recordConsent(admin, teacher.id, consentInput(fresh.file.id));
    expect((await db.teacher.findUniqueOrThrow({ where: { id: teacher.id } })).status).toBe("DRAFT");
    expect(await db.consentRecord.count({ where: { teacherId: teacher.id } })).toBe(2);
    // The first document is still kept as proof.
    expect(await db.storedFile.findUnique({ where: { id: old.id } })).not.toBeNull();
  });
});
