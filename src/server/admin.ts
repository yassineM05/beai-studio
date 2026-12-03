import { randomInt, randomUUID } from "node:crypto";
import { z } from "zod";
import { Prisma, type Role } from "../generated/prisma/client.ts";
import { generateJoinCode } from "../lib/join-code.ts";
import { audit, type RequestMeta } from "./audit.ts";
import { ROLE_LABELS, type SessionUser } from "./auth/permissions.ts";
import { db } from "./db.ts";
import { badRequest, conflict, forbidden, notFound } from "./errors.ts";
import { invitationMail, sendMail } from "./mail.ts";

// Schools, classes, staff invitations and the audit log viewer.

function assertSchoolAccess(actor: SessionUser, schoolId: string) {
  if (actor.role === "PLATFORM_ADMIN") return;
  if (actor.role === "SCHOOL_ADMIN" && actor.schoolId === schoolId) return;
  throw notFound("Établissement introuvable.");
}

export async function listSchools(actor: SessionUser) {
  if (actor.role !== "PLATFORM_ADMIN" && actor.role !== "SCHOOL_ADMIN") throw forbidden();
  return db.school.findMany({
    where: actor.role === "PLATFORM_ADMIN" ? {} : { id: actor.schoolId ?? "__none__" },
    orderBy: { name: "asc" },
    include: {
      classrooms: {
        orderBy: { name: "asc" },
        include: { _count: { select: { enrollments: true, assignments: true } } },
      },
      _count: { select: { teachers: true, users: true } },
    },
  });
}

const schoolSchema = z.object({
  name: z.string().trim().min(2, "Nom trop court").max(120),
  city: z.string().trim().max(80).optional().nullable(),
});

function slugify(value: string): string {
  return (
    value
      .normalize("NFD")
      .replace(/\p{Diacritic}/gu, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 60) || "etablissement"
  );
}

export async function createSchool(actor: SessionUser, input: unknown, request?: RequestMeta) {
  if (actor.role !== "PLATFORM_ADMIN") throw forbidden();
  const data = schoolSchema.parse(input);
  const base = slugify(data.name);
  let slug = base;
  for (let i = 2; await db.school.findUnique({ where: { slug } }); i++) slug = `${base}-${i}`;
  return db.$transaction(async (tx) => {
    const school = await tx.school.create({ data: { name: data.name, city: data.city ?? null, slug } });
    await audit(
      { actor, action: "school.created", targetType: "school", targetId: school.id, schoolId: school.id, request },
      tx,
    );
    return school;
  });
}

const classroomSchema = z.object({
  name: z.string().trim().min(1, "Nom requis").max(60),
  level: z.string().trim().min(1, "Niveau requis").max(40),
});

export async function createClassroom(
  actor: SessionUser,
  schoolId: string,
  input: unknown,
  request?: RequestMeta,
) {
  assertSchoolAccess(actor, schoolId);
  const data = classroomSchema.parse(input);
  if (!(await db.school.findUnique({ where: { id: schoolId } }))) throw notFound("Établissement introuvable.");
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      return await db.$transaction(async (tx) => {
        const classroom = await tx.classroom.create({
          data: { schoolId, name: data.name, level: data.level, joinCode: generateJoinCode(randomInt) },
        });
        await audit(
          {
            actor,
            action: "classroom.created",
            targetType: "classroom",
            targetId: classroom.id,
            schoolId,
            request,
          },
          tx,
        );
        return classroom;
      });
    } catch (error) {
      // Join code collision: try another one.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") continue;
      throw error;
    }
  }
  throw conflict("join_code", "Impossible de générer un code de classe. Réessayez.");
}

const inviteSchema = z.object({
  name: z.string().trim().min(2, "Nom requis").max(80),
  email: z.email("Adresse e-mail invalide").transform((v) => v.toLowerCase()),
  role: z.enum(["TEACHER", "SCHOOL_ADMIN", "PLATFORM_ADMIN"]),
  schoolId: z.string().min(1).nullable().optional(),
  /** Real teacher profile this account belongs to (lets the teacher withdraw consent). */
  teacherId: z.string().min(1).nullable().optional(),
});

export async function inviteUser(actor: SessionUser, input: unknown, request?: RequestMeta) {
  const data = inviteSchema.parse(input);
  let schoolId: string | null = data.schoolId ?? null;

  if (actor.role === "SCHOOL_ADMIN") {
    if (data.role === "PLATFORM_ADMIN") throw forbidden();
    if (schoolId && schoolId !== actor.schoolId) throw forbidden();
    schoolId = actor.schoolId;
  } else if (actor.role !== "PLATFORM_ADMIN") {
    throw forbidden();
  }
  if (data.role === "PLATFORM_ADMIN") schoolId = null;
  else if (!schoolId) throw badRequest("school_required", "Choisissez un établissement.");

  const school = schoolId ? await db.school.findUnique({ where: { id: schoolId } }) : null;
  if (schoolId && !school) throw notFound("Établissement introuvable.");

  if (data.teacherId) {
    if (data.role !== "TEACHER") throw badRequest("invalid_link", "Seul un compte professeur peut être lié.");
    const teacher = await db.teacher.findUnique({ where: { id: data.teacherId } });
    if (!teacher || teacher.kind !== "REAL" || teacher.schoolId !== schoolId) {
      throw badRequest("invalid_link", "Profil de professeur introuvable dans cet établissement.");
    }
    if (teacher.userId) throw conflict("already_linked", "Ce professeur a déjà un compte.");
  }

  if (await db.user.findUnique({ where: { email: data.email } })) {
    throw conflict("email_taken", "Un compte existe déjà avec cette adresse.");
  }

  const user = await db.$transaction(async (tx) => {
    const user = await tx.user.create({
      data: {
        id: randomUUID(),
        name: data.name,
        email: data.email,
        // The admin vouches for the address; the person proves it when they
        // set their password with the emailed code.
        emailVerified: true,
        role: data.role as Role,
        schoolId,
      },
    });
    if (data.teacherId) {
      await tx.teacher.update({ where: { id: data.teacherId }, data: { userId: user.id } });
    }
    await audit(
      {
        actor,
        action: "user.invited",
        targetType: "user",
        targetId: user.id,
        schoolId,
        metadata: { role: data.role, teacherId: data.teacherId ?? null },
        request,
      },
      tx,
    );
    return user;
  });

  await sendMail(invitationMail(user.email, user.name, ROLE_LABELS[user.role], school?.name ?? null));
  return user;
}

const auditQuerySchema = z.object({
  cursor: z.string().optional(),
  action: z.string().optional(),
  targetId: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

export async function listAuditLogs(actor: SessionUser, query: unknown) {
  if (actor.role !== "PLATFORM_ADMIN" && actor.role !== "SCHOOL_ADMIN") throw forbidden();
  const q = auditQuerySchema.parse(query);
  const where: Prisma.AuditLogWhereInput = {
    ...(actor.role === "SCHOOL_ADMIN" ? { schoolId: actor.schoolId ?? "__none__" } : {}),
    ...(q.action ? { action: q.action } : {}),
    ...(q.targetId
      ? {
          OR: [
            { targetId: q.targetId },
            { metadata: { path: ["teacherId"], equals: q.targetId } },
          ],
        }
      : {}),
  };
  const rows = await db.auditLog.findMany({
    where,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: q.limit + 1,
    ...(q.cursor ? { cursor: { id: q.cursor }, skip: 1 } : {}),
    include: { actor: { select: { name: true, email: true } } },
  });
  const hasMore = rows.length > q.limit;
  const items = hasMore ? rows.slice(0, q.limit) : rows;
  return { items, nextCursor: hasMore ? items[items.length - 1].id : null };
}
