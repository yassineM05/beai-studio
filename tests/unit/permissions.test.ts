import { describe, expect, it } from "vitest";
import {
  adminTeacherScope,
  canManageTeacher,
  canReadFile,
  canWithdrawConsent,
  homeFor,
  studentTeacherScope,
  type SessionUser,
} from "../../src/server/auth/permissions.ts";

const user = (role: SessionUser["role"], schoolId: string | null, id = `${role}-${schoolId}`): SessionUser => ({
  id,
  name: id,
  email: `${id}@beai.test`,
  role,
  schoolId,
});

const platform = user("PLATFORM_ADMIN", null);
const adminA = user("SCHOOL_ADMIN", "A");
const adminB = user("SCHOOL_ADMIN", "B");
const orphanAdmin = user("SCHOOL_ADMIN", null);
const studentA = user("STUDENT", "A");
const teacherUser = user("TEACHER", "A", "prof-1");

const teacherA = { schoolId: "A", userId: "prof-1", status: "PUBLISHED", kind: "REAL" };
const historical = { schoolId: null, userId: null, status: "PUBLISHED", kind: "HISTORICAL" };

describe("gestion des professeurs", () => {
  it("l'admin plateforme gère tout, l'admin d'établissement seulement son école", () => {
    expect(canManageTeacher(platform, teacherA)).toBe(true);
    expect(canManageTeacher(adminA, teacherA)).toBe(true);
    expect(canManageTeacher(adminB, teacherA)).toBe(false);
    expect(canManageTeacher(orphanAdmin, { schoolId: null })).toBe(false);
    expect(canManageTeacher(studentA, teacherA)).toBe(false);
    expect(canManageTeacher(teacherUser, teacherA)).toBe(false);
  });

  it("restreint la liste du back-office à l'école de l'admin", () => {
    expect(adminTeacherScope(platform)).toEqual({});
    expect(adminTeacherScope(adminA)).toEqual({ schoolId: "A" });
    expect(adminTeacherScope(orphanAdmin)).toEqual({ id: "__none__" });
    expect(adminTeacherScope(studentA)).toEqual({ id: "__none__" });
  });

  it("montre aux élèves les avatars publiés de leur école et les figures historiques", () => {
    expect(studentTeacherScope(studentA)).toEqual({
      status: "PUBLISHED",
      OR: [{ schoolId: "A" }, { kind: "HISTORICAL", schoolId: null }],
    });
    expect(studentTeacherScope(user("STUDENT", null))).toEqual({
      status: "PUBLISHED",
      OR: [{ kind: "HISTORICAL", schoolId: null }],
    });
  });

  it("envoie chaque rôle sur son espace", () => {
    expect(homeFor("STUDENT")).toBe("/eleve");
    expect(homeFor("TEACHER")).toBe("/prof");
    expect(homeFor("SCHOOL_ADMIN")).toBe("/admin");
    expect(homeFor("PLATFORM_ADMIN")).toBe("/admin");
  });
});

describe("accès aux fichiers", () => {
  const raw = { kind: "FACE_PHOTO", biometric: true, teacher: teacherA };
  const generated = { kind: "GENERATED_ASSET", biometric: false, teacher: teacherA };

  it("les fichiers biométriques bruts : admins de l'école et le professeur lui-même", () => {
    expect(canReadFile(adminA, raw)).toBe(true);
    expect(canReadFile(platform, raw)).toBe(true);
    expect(canReadFile(teacherUser, raw)).toBe(true);
    expect(canReadFile(adminB, raw)).toBe(false);
    expect(canReadFile(studentA, raw)).toBe(false);
  });

  it("les élèves ne voient que les ressources générées d'un avatar publié de leur école", () => {
    expect(canReadFile(studentA, generated)).toBe(true);
    expect(canReadFile(user("STUDENT", "B"), generated)).toBe(false);
    expect(canReadFile(studentA, { ...generated, teacher: { ...teacherA, status: "REVIEW" } })).toBe(false);
    expect(canReadFile(user("STUDENT", "B"), { ...generated, teacher: historical })).toBe(true);
  });

  it("un fichier sans professeur n'est lisible que par l'admin plateforme", () => {
    const orphan = { kind: "GENERATED_ASSET", biometric: false, teacher: null };
    expect(canReadFile(platform, orphan)).toBe(true);
    expect(canReadFile(adminA, orphan)).toBe(false);
  });
});

describe("retrait du consentement", () => {
  it("par un admin de l'école ou par le professeur lui-même, personne d'autre", () => {
    expect(canWithdrawConsent(adminA, teacherA)).toBe(true);
    expect(canWithdrawConsent(teacherUser, teacherA)).toBe(true);
    expect(canWithdrawConsent(adminB, teacherA)).toBe(false);
    expect(canWithdrawConsent(studentA, teacherA)).toBe(false);
    expect(canWithdrawConsent(user("TEACHER", "A", "prof-2"), teacherA)).toBe(false);
  });
});
