import { z } from "zod";
import { requestMeta } from "@/server/audit";
import { ADMIN_ROLES } from "@/server/auth/permissions";
import { json, requireApiUser, route, type IdContext } from "@/server/http";
import { setTeacherClasses } from "@/server/teachers/teachers";

const body = z.object({ classroomIds: z.array(z.string().min(1)).max(200) });

export const PUT = route<IdContext>(async (request, { params }) => {
  const actor = await requireApiUser(request, ADMIN_ROLES);
  const { classroomIds } = body.parse(await request.json());
  await setTeacherClasses(actor, (await params).id, classroomIds, requestMeta(request.headers));
  return json({ ok: true });
});
