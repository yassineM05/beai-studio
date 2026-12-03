import { db } from "../db.ts";
import type { SessionUser } from "./permissions.ts";

/** What the app shell shows about the signed-in user. */
export async function shellUser(user: SessionUser) {
  const school = user.schoolId
    ? await db.school.findUnique({ where: { id: user.schoolId }, select: { name: true } })
    : null;
  return { name: user.name, email: user.email, role: user.role, schoolName: school?.name ?? null };
}
