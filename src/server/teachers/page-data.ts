import { notFound } from "next/navigation";
import type { SessionUser } from "../auth/permissions.ts";
import { db } from "../db.ts";
import { AppError } from "../errors.ts";
import { teacherDetailView } from "./view.ts";

/** Detail view for a page: unknown or out-of-scope teachers render the 404 page. */
export async function teacherDetailOr404(actor: SessionUser, id: string) {
  try {
    return await teacherDetailView(actor, id);
  } catch (error) {
    if (error instanceof AppError && error.status === 404) notFound();
    throw error;
  }
}

export async function classesOfSchool(schoolId: string | null) {
  if (!schoolId) return [];
  return db.classroom.findMany({
    where: { schoolId },
    orderBy: { name: "asc" },
    select: { id: true, name: true, level: true, joinCode: true },
  });
}
