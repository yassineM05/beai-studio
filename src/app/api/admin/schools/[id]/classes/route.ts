import { createClassroom } from "@/server/admin";
import { requestMeta } from "@/server/audit";
import { ADMIN_ROLES } from "@/server/auth/permissions";
import { json, requireApiUser, route, type IdContext } from "@/server/http";

export const POST = route<IdContext>(async (request, { params }) => {
  const actor = await requireApiUser(request, ADMIN_ROLES);
  const classroom = await createClassroom(
    actor,
    (await params).id,
    await request.json(),
    requestMeta(request.headers),
  );
  return json({ classroom }, 201);
});
