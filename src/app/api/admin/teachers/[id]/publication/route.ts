import { requestMeta } from "@/server/audit";
import { ADMIN_ROLES } from "@/server/auth/permissions";
import { json, requireApiUser, route, type IdContext } from "@/server/http";
import { teacherDto } from "@/server/teachers/dto";
import { publishTeacher, unpublishTeacher } from "@/server/teachers/publication";

export const POST = route<IdContext>(async (request, { params }) => {
  const actor = await requireApiUser(request, ADMIN_ROLES);
  const teacher = await publishTeacher(actor, (await params).id, requestMeta(request.headers));
  return json({ teacher: teacherDto(teacher) });
});

export const DELETE = route<IdContext>(async (request, { params }) => {
  const actor = await requireApiUser(request, ADMIN_ROLES);
  const teacher = await unpublishTeacher(actor, (await params).id, requestMeta(request.headers));
  return json({ teacher: teacherDto(teacher) });
});
