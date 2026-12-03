import { beforeEach, describe, expect, it } from "vitest";
import { listAuditLogs } from "../../src/server/admin.ts";
import { studentTeacherScope, type SessionUser } from "../../src/server/auth/permissions.ts";
import { db } from "../../src/server/db.ts";
import { issueFileLink } from "../../src/server/files-access.ts";
import { recordConsent, withdrawConsent } from "../../src/server/teachers/consent.ts";
import { requestGeneration } from "../../src/server/teachers/generation.ts";
import { createTeacher, getTeacherDetail, listTeachersForAdmin } from "../../src/server/teachers/teachers.ts";
import { HISTORICAL_IDENTITY, IDENTITY, consentInput, makeSchool, makeUser, rejection, resetDatabase, upload } from "../helpers.ts";

// School isolation: everything belonging to school A answers "not found" to
// school B, and students only ever see published avatars of their own school.

let adminA: SessionUser;
let adminB: SessionUser;
let platform: SessionUser;
let schoolA: string;
let schoolB: string;

beforeEach(async () => {
  await resetDatabase();
  schoolA = (await makeSchool("Lycée A")).id;
  schoolB = (await makeSchool("Lycée B")).id;
  adminA = await makeUser("SCHOOL_ADMIN", schoolA);
  adminB = await makeUser("SCHOOL_ADMIN", schoolB);
  platform = await makeUser("PLATFORM_ADMIN", null);
});

describe("isolement par établissement", () => {
  it("un admin d'une autre école ne voit ni ne touche les professeurs de l'école A", async () => {
    const teacher = await createTeacher(adminA, IDENTITY);
    const { file } = await upload(adminA, teacher.id, "CONSENT_DOCUMENT", "consent.pdf");

    expect((await listTeachersForAdmin(adminA)).map((t) => t.id)).toEqual([teacher.id]);
    expect(await listTeachersForAdmin(adminB)).toEqual([]);
    expect((await listTeachersForAdmin(platform)).map((t) => t.id)).toEqual([teacher.id]);

    for (const attempt of [
      getTeacherDetail(adminB, teacher.id),
      upload(adminB, teacher.id, "CONSENT_DOCUMENT", "consent.pdf"),
      recordConsent(adminB, teacher.id, consentInput(file.id)),
      requestGeneration(adminB, teacher.id),
      withdrawConsent(adminB, teacher.id, { confirmName: "Claire Martin" }),
      issueFileLink(adminB, file.id),
    ]) {
      expect(await rejection(attempt)).toMatchObject({ status: 404 });
    }
    expect(await db.storedFile.count()).toBe(1);
    expect(await db.consentRecord.count()).toBe(0);
  });

  it("un admin d'établissement crée toujours dans sa propre école", async () => {
    const forced = await createTeacher(adminA, { ...IDENTITY, schoolId: schoolA });
    expect(forced.schoolId).toBe(schoolA);
    expect((await rejection(createTeacher(adminA, { ...IDENTITY, schoolId: schoolB }))).status).toBe(403);
    const student = await makeUser("STUDENT", schoolA);
    expect((await rejection(createTeacher(student, IDENTITY))).status).toBe(403);
  });

  it("le journal d'audit d'une école n'expose pas l'autre", async () => {
    await createTeacher(adminA, IDENTITY);
    await createTeacher(adminB, { ...IDENTITY, displayName: "Paul Girard" });
    const a = await listAuditLogs(adminA, {});
    const b = await listAuditLogs(adminB, {});
    expect(a.items.every((i) => i.schoolId === schoolA)).toBe(true);
    expect(b.items.every((i) => i.schoolId === schoolB)).toBe(true);
    expect((await listAuditLogs(platform, {})).items).toHaveLength(2);
  });

  it("un élève ne voit que les avatars publiés de son école et les figures historiques", async () => {
    const draftA = await createTeacher(adminA, { ...IDENTITY, displayName: "Brouillon A" });
    const publishedA = await createTeacher(adminA, { ...IDENTITY, displayName: "Publié A" });
    const publishedB = await createTeacher(adminB, { ...IDENTITY, displayName: "Publié B" });
    const curie = await createTeacher(platform, { ...HISTORICAL_IDENTITY, displayName: "Marie Curie" });
    const localHistorical = await createTeacher(adminB, { ...HISTORICAL_IDENTITY, displayName: "Figure B" });
    await db.teacher.updateMany({
      where: { id: { in: [publishedA.id, publishedB.id, curie.id, localHistorical.id] } },
      data: { status: "PUBLISHED" },
    });

    const student = await makeUser("STUDENT", schoolA);
    const visible = await db.teacher.findMany({ where: studentTeacherScope(student), select: { id: true } });
    expect(visible.map((t) => t.id).sort()).toEqual([publishedA.id, curie.id].sort());
    expect(visible.map((t) => t.id)).not.toContain(draftA.id);
  });
});
