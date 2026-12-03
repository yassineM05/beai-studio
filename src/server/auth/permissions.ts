import type { Prisma, Role } from "../../generated/prisma/client.ts";

// Pure authorization rules, shared by pages, API routes and tests. Every data
// access for a signed-in user goes through one of these.

export type SessionUser = {
  id: string;
  name: string;
  email: string;
  role: Role;
  schoolId: string | null;
};

export const ROLE_LABELS: Record<Role, string> = {
  STUDENT: "élève",
  TEACHER: "professeur",
  SCHOOL_ADMIN: "administrateur d'établissement",
  PLATFORM_ADMIN: "administrateur de la plateforme",
};

export const ADMIN_ROLES: Role[] = ["SCHOOL_ADMIN", "PLATFORM_ADMIN"];

export function isAdmin(user: Pick<SessionUser, "role">): boolean {
  return ADMIN_ROLES.includes(user.role);
}

export function homeFor(role: Role): string {
  switch (role) {
    case "STUDENT":
      return "/eleve";
    case "TEACHER":
      return "/prof";
    default:
      return "/admin";
  }
}

type TeacherScope = { schoolId: string | null };

/** Create, edit, upload, generate, withdraw on behalf of. */
export function canManageTeacher(user: SessionUser, teacher: TeacherScope): boolean {
  if (user.role === "PLATFORM_ADMIN") return true;
  if (user.role === "SCHOOL_ADMIN") return user.schoolId !== null && teacher.schoolId === user.schoolId;
  return false;
}

/** Teachers an admin may see in the back office. */
export function adminTeacherScope(user: SessionUser): Prisma.TeacherWhereInput {
  if (user.role === "PLATFORM_ADMIN") return {};
  if (user.role === "SCHOOL_ADMIN" && user.schoolId) return { schoolId: user.schoolId };
  return { id: "__none__" };
}

/**
 * Teachers a student may talk to: published avatars of their own school, plus
 * platform-wide historical figures. A real teacher is never visible outside
 * their school.
 */
export function studentTeacherScope(user: SessionUser): Prisma.TeacherWhereInput {
  const ownSchool: Prisma.TeacherWhereInput[] = user.schoolId ? [{ schoolId: user.schoolId }] : [];
  return {
    status: "PUBLISHED",
    OR: [...ownSchool, { kind: "HISTORICAL", schoolId: null }],
  };
}

type FileScope = {
  kind: string;
  biometric: boolean;
  teacher: { schoolId: string | null; userId: string | null; status: string; kind: string } | null;
};

/**
 * Raw biometric files and consent documents: admins of the teacher's school and
 * the teacher themself. Generated, non-biometric assets of a published avatar:
 * also the students who can see that avatar.
 */
export function canReadFile(user: SessionUser, file: FileScope): boolean {
  const teacher = file.teacher;
  if (!teacher) return user.role === "PLATFORM_ADMIN";
  if (canManageTeacher(user, teacher)) return true;
  if (teacher.userId !== null && teacher.userId === user.id) return true;
  if (user.role === "STUDENT" && !file.biometric && file.kind === "GENERATED_ASSET") {
    if (teacher.status !== "PUBLISHED") return false;
    return (
      (teacher.schoolId !== null && teacher.schoolId === user.schoolId) ||
      (teacher.kind === "HISTORICAL" && teacher.schoolId === null)
    );
  }
  return false;
}

/** Withdrawal: an admin on the teacher's behalf, or the teacher themself. */
export function canWithdrawConsent(
  user: SessionUser,
  teacher: TeacherScope & { userId: string | null },
): boolean {
  return canManageTeacher(user, teacher) || (teacher.userId !== null && teacher.userId === user.id);
}
