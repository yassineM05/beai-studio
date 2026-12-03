import { inviteUser } from "@/server/admin";
import { requestMeta } from "@/server/audit";
import { ADMIN_ROLES } from "@/server/auth/permissions";
import { json, requireApiUser, route } from "@/server/http";

export const POST = route(async (request) => {
  const actor = await requireApiUser(request, ADMIN_ROLES);
  const user = await inviteUser(actor, await request.json(), requestMeta(request.headers));
  return json({ user: { id: user.id, name: user.name, email: user.email, role: user.role } }, 201);
});
