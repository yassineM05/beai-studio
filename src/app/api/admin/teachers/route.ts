import { requestMeta } from "@/server/audit";
import { ADMIN_ROLES } from "@/server/auth/permissions";
import { json, requireApiUser, route } from "@/server/http";
import { teacherDto } from "@/server/teachers/dto";
import { createTeacher } from "@/server/teachers/teachers";
import { teacherListView } from "@/server/teachers/view";

export const GET = route(async (request) => {
  const actor = await requireApiUser(request, ADMIN_ROLES);
  return json({ teachers: await teacherListView(actor) });
});

export const POST = route(async (request) => {
  const actor = await requireApiUser(request, ADMIN_ROLES);
  const teacher = await createTeacher(actor, await request.json(), requestMeta(request.headers));
  return json({ teacher: teacherDto(teacher) }, 201);
});
