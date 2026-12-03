import { requestMeta } from "@/server/audit";
import { ADMIN_ROLES } from "@/server/auth/permissions";
import { json, requireApiUser, route, type IdContext } from "@/server/http";
import { teacherDto } from "@/server/teachers/dto";
import { updateTeacher } from "@/server/teachers/teachers";
import { teacherDetailView } from "@/server/teachers/view";

export const GET = route<IdContext>(async (request, { params }) => {
  const actor = await requireApiUser(request, ADMIN_ROLES);
  return json(await teacherDetailView(actor, (await params).id));
});

export const PATCH = route<IdContext>(async (request, { params }) => {
  const actor = await requireApiUser(request, ADMIN_ROLES);
  const teacher = await updateTeacher(
    actor,
    (await params).id,
    await request.json(),
    requestMeta(request.headers),
  );
  return json({ teacher: teacherDto(teacher) });
});
