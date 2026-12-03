import { createSchool, listSchools } from "@/server/admin";
import { requestMeta } from "@/server/audit";
import { ADMIN_ROLES } from "@/server/auth/permissions";
import { json, requireApiUser, route } from "@/server/http";

export const GET = route(async (request) => {
  const actor = await requireApiUser(request, ADMIN_ROLES);
  return json({ schools: await listSchools(actor) });
});

export const POST = route(async (request) => {
  const actor = await requireApiUser(request, ["PLATFORM_ADMIN"]);
  const school = await createSchool(actor, await request.json(), requestMeta(request.headers));
  return json({ school }, 201);
});
