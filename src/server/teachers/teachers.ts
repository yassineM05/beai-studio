import { checkHistoricalFields, createTeacherSchema, updateTeacherSchema } from "../../lib/teacher-schema.ts";
import { audit, type RequestMeta } from "../audit.ts";
import { adminTeacherScope, type SessionUser } from "../auth/permissions.ts";
import { db } from "../db.ts";
import { badRequest, conflict, forbidden } from "../errors.ts";
import { loadManagedTeacher } from "./access.ts";

function invalid(path: string, message: string): never {
  throw badRequest("invalid_input", message, [{ path, message }]);
}

export async function createTeacher(actor: SessionUser, input: unknown, request?: RequestMeta) {
  const data = createTeacherSchema.parse(input);

  let schoolId: string | null;
  if (actor.role === "SCHOOL_ADMIN") {
    if (!actor.schoolId) throw forbidden("Votre compte n'est rattaché à aucun établissement.");
    if (data.schoolId && data.schoolId !== actor.schoolId) throw forbidden();
    schoolId = actor.schoolId;
  } else if (actor.role === "PLATFORM_ADMIN") {
    schoolId = data.schoolId ?? null;
    if (data.kind === "REAL" && !schoolId) {
      throw badRequest("school_required", "Un professeur réel doit être rattaché à un établissement.");
    }
    if (schoolId && !(await db.school.findUnique({ where: { id: schoolId } }))) {
      throw badRequest("school_not_found", "Établissement introuvable.");
    }
  } else {
    throw forbidden();
  }

  return db.$transaction(async (tx) => {
    const teacher = await tx.teacher.create({
      data: {
        kind: data.kind,
        displayName: data.displayName,
        honorific: data.honorific,
        bio: data.bio,
        subjects: data.subjects,
        levels: data.levels,
        languages: data.languages,
        schoolId,
        era: data.era,
        birthYear: data.birthYear,
        deathYear: data.deathYear,
        sources: data.sources,
        createdById: actor.id,
      },
    });
    await audit(
      {
        actor,
        action: "teacher.created",
        targetType: "teacher",
        targetId: teacher.id,
        schoolId,
        metadata: { kind: teacher.kind, displayName: teacher.displayName },
        request,
      },
      tx,
    );
    return teacher;
  });
}

export async function updateTeacher(
  actor: SessionUser,
  teacherId: string,
  input: unknown,
  request?: RequestMeta,
) {
  const teacher = await loadManagedTeacher(actor, teacherId);
  if (teacher.status === "CONSENT_WITHDRAWN") {
    throw conflict("consent_withdrawn", "Le consentement de ce professeur a été retiré.");
  }
  const parsed = updateTeacherSchema.parse(input);
  const data = Object.fromEntries(Object.entries(parsed).filter(([, v]) => v !== undefined)) as typeof parsed;
  // Historical fields are checked against the values they will end up next to.
  checkHistoricalFields(
    teacher.kind,
    teacher.kind === "REAL"
      ? data
      : {
          era: data.era,
          birthYear: data.birthYear === undefined ? teacher.birthYear : data.birthYear,
          deathYear: data.deathYear === undefined ? teacher.deathYear : data.deathYear,
        },
    invalid,
  );
  return db.$transaction(async (tx) => {
    const updated = await tx.teacher.update({ where: { id: teacher.id }, data });
    await audit(
      {
        actor,
        action: "teacher.updated",
        targetType: "teacher",
        targetId: teacher.id,
        schoolId: teacher.schoolId,
        metadata: { fields: Object.keys(data) },
        request,
      },
      tx,
    );
    return updated;
  });
}

export async function listTeachersForAdmin(actor: SessionUser) {
  return db.teacher.findMany({
    where: adminTeacherScope(actor),
    orderBy: [{ updatedAt: "desc" }],
    include: {
      school: { select: { id: true, name: true } },
      consents: { where: { status: "ACTIVE" }, select: { id: true } },
      _count: { select: { files: true, jobs: true } },
    },
  });
}

export async function getTeacherDetail(actor: SessionUser, teacherId: string) {
  const teacher = await loadManagedTeacher(actor, teacherId);
  const [school, consents, files, jobs, assignments, auditTrail] = await Promise.all([
    teacher.schoolId ? db.school.findUnique({ where: { id: teacher.schoolId } }) : null,
    db.consentRecord.findMany({ where: { teacherId }, orderBy: { recordedAt: "desc" } }),
    db.storedFile.findMany({ where: { teacherId }, orderBy: { createdAt: "asc" } }),
    db.generationJob.findMany({ where: { teacherId }, orderBy: { createdAt: "desc" }, take: 50 }),
    db.teacherAssignment.findMany({
      where: { teacherId },
      include: { classroom: { select: { id: true, name: true, level: true } } },
    }),
    db.auditLog.findMany({
      where: {
        OR: [
          { targetType: "teacher", targetId: teacherId },
          { metadata: { path: ["teacherId"], equals: teacherId } },
        ],
      },
      orderBy: { createdAt: "desc" },
      take: 50,
      include: { actor: { select: { name: true, email: true } } },
    }),
  ]);
  return { teacher, school, consents, files, jobs, assignments, auditTrail };
}

/** Classes of the teacher's school whose students get this avatar under "Mes profs". */
export async function setTeacherClasses(
  actor: SessionUser,
  teacherId: string,
  classroomIds: string[],
  request?: RequestMeta,
) {
  const teacher = await loadManagedTeacher(actor, teacherId);
  const unique = [...new Set(classroomIds)];
  const classes = await db.classroom.findMany({ where: { id: { in: unique } } });
  if (classes.length !== unique.length || classes.some((c) => c.schoolId !== teacher.schoolId)) {
    throw badRequest("invalid_classes", "Certaines classes n'appartiennent pas à l'établissement du professeur.");
  }
  await db.$transaction(async (tx) => {
    await tx.teacherAssignment.deleteMany({ where: { teacherId } });
    if (unique.length) {
      await tx.teacherAssignment.createMany({
        data: unique.map((classroomId) => ({ teacherId, classroomId })),
      });
    }
    await audit(
      {
        actor,
        action: "teacher.assigned",
        targetType: "teacher",
        targetId: teacherId,
        schoolId: teacher.schoolId,
        metadata: { classroomIds: unique },
        request,
      },
      tx,
    );
  });
}
