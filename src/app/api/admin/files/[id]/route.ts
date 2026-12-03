import { requestMeta } from "@/server/audit";
import { ADMIN_ROLES } from "@/server/auth/permissions";
import { json, requireApiUser, route, type IdContext } from "@/server/http";
import { deleteTeacherFile } from "@/server/teachers/files";

export const DELETE = route<IdContext>(async (request, { params }) => {
  const actor = await requireApiUser(request, ADMIN_ROLES);
  await deleteTeacherFile(actor, (await params).id, requestMeta(request.headers));
  return json({ ok: true });
});
