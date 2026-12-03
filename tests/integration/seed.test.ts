import { beforeEach, describe, expect, it } from "vitest";
import { seedDemo } from "../../prisma/demo/seed-demo.ts";
import { studentTeacherScope, type SessionUser } from "../../src/server/auth/permissions.ts";
import { db } from "../../src/server/db.ts";
import { withdrawConsent } from "../../src/server/teachers/consent.ts";
import { prepareStudentQuestion, streamAnswer, type TutorStreamEvent } from "../../src/server/tutor/service.ts";
import { resetDatabase } from "../helpers.ts";

// P6: `npm run seed` builds a usable demo — published avatars that answer —
// and can be run again without duplicating anything.

beforeEach(resetDatabase);

async function user(email: string): Promise<SessionUser> {
  const u = await db.user.findUniqueOrThrow({ where: { email } });
  return { id: u.id, name: u.name, email: u.email, role: u.role, schoolId: u.schoolId };
}

async function counts() {
  return {
    users: await db.user.count(),
    teachers: await db.teacher.count(),
    files: await db.storedFile.count(),
    jobs: await db.generationJob.count(),
    manners: await db.mannerProfile.count(),
    voices: await db.voiceProfile.count(),
    consents: await db.consentRecord.count(),
    enrollments: await db.enrollment.count(),
  };
}

describe("jeu de démonstration", () => {
  it("publie un professeur de démo avec son consentement et Pythagore, prêts à répondre", { timeout: 90_000 }, async () => {
    const report = await seedDemo();
    expect(report.lines).toEqual(["Mme Claire Martin : PUBLISHED.", "Pythagore : PUBLISHED."]);
    expect(report.simulated).toEqual(["avatar", "voice", "manners", "tutor"]);

    const claire = await db.teacher.findFirstOrThrow({
      where: { displayName: "Claire Martin" },
      include: { consents: true, files: true, assignments: true, voiceProfiles: true, mannerProfiles: true },
    });
    expect(claire).toMatchObject({ kind: "REAL", status: "PUBLISHED", honorific: "Mme" });
    expect(claire.consents).toEqual([expect.objectContaining({ status: "ACTIVE", signerName: "Claire Martin" })]);
    expect(claire.files.map((f) => f.kind).sort()).toEqual(
      expect.arrayContaining(["BODY_PHOTO", "CONSENT_DOCUMENT", "COURSE_MATERIAL", "FACE_PHOTO", "GENERATED_ASSET", "VOICE_SAMPLE"]),
    );
    expect(claire.assignments).toHaveLength(2);
    expect(claire.voiceProfiles).toEqual([expect.objectContaining({ kind: "CLONED", status: "READY" })]);
    expect(claire.mannerProfiles.map((m) => m.status)).toEqual(["ACTIVE"]);
    expect(claire.userId).toBe((await user("claire.martin@lycee-demo.test")).id);

    const pythagore = await db.teacher.findFirstOrThrow({
      where: { displayName: "Pythagore" },
      include: { voiceProfiles: true },
    });
    expect(pythagore).toMatchObject({ kind: "HISTORICAL", status: "PUBLISHED", schoolId: null, birthYear: -570, deathYear: -495 });
    expect(pythagore.sources).toContain("« Tout est nombre »");
    expect(pythagore.voiceProfiles).toEqual([expect.objectContaining({ kind: "LIBRARY", providerVoiceId: "mock-solennelle" })]);

    // Léa (2nde B) sees both; Tom, in the other school, only Pythagore.
    const lea = await user("eleve@lycee-demo.test");
    const tom = await user("eleve@college-demo.test");
    const visible = async (u: SessionUser) =>
      (await db.teacher.findMany({ where: studentTeacherScope(u), select: { displayName: true } })).map((t) => t.displayName).sort();
    expect(await visible(lea)).toEqual(["Claire Martin", "Pythagore"]);
    expect(await visible(tom)).toEqual(["Pythagore"]);

    // Her avatar answers from her course.
    const events: TutorStreamEvent[] = [];
    for await (const e of streamAnswer(await prepareStudentQuestion(lea, claire.id, { question: "C'est quoi la loi d'Ohm ?", speech: false }))) {
      events.push(e);
    }
    const start = events.find((e) => e.type === "start") as Extract<TutorStreamEvent, { type: "start" }>;
    expect(start.excerpts[0]?.title).toBe("cours-circuits-electriques.md");
    expect(events.some((e) => e.type === "done")).toBe(true);
  });

  it("peut être relancé sans rien dupliquer, et ne ressuscite pas un consentement retiré", { timeout: 90_000 }, async () => {
    await seedDemo();
    const before = await counts();
    expect(await seedDemo()).toMatchObject({ lines: ["Mme Claire Martin : PUBLISHED.", "Pythagore : PUBLISHED."] });
    expect(await counts()).toEqual(before);

    const claire = await db.teacher.findFirstOrThrow({ where: { displayName: "Claire Martin" } });
    await withdrawConsent(await user("direction@lycee-demo.test"), claire.id, { confirmName: "Claire Martin" });
    const again = await seedDemo();
    expect(again.lines[0]).toMatch(/consentement retiré, laissée telle quelle/);
    expect(await db.teacher.findUniqueOrThrow({ where: { id: claire.id } })).toMatchObject({ status: "CONSENT_WITHDRAWN" });
    expect(await db.teacher.count()).toBe(2);
  });

  it("complète un professeur laissé en brouillon par une version précédente du seed", { timeout: 90_000 }, async () => {
    const school = await db.school.create({
      data: { slug: "lycee-de-demonstration", name: "Lycée de démonstration", city: "Lyon" },
    });
    await db.teacher.create({
      data: {
        kind: "REAL",
        displayName: "Claire Martin",
        honorific: "Mme",
        subjects: ["Physique-Chimie"],
        levels: ["Seconde"],
        languages: ["fr"],
        schoolId: school.id,
      },
    });
    await seedDemo();
    const teachers = await db.teacher.findMany({ where: { displayName: "Claire Martin" } });
    expect(teachers.map((t) => t.status)).toEqual(["PUBLISHED"]);
  });
});
