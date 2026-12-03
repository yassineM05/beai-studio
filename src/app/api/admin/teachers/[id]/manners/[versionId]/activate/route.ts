import { requestMeta } from "@/server/audit";
import { ADMIN_ROLES } from "@/server/auth/permissions";
import { json, requireApiUser, route } from "@/server/http";
import { activateManner } from "@/server/manners/service";

type Context = { params: Promise<{ id: string; versionId: string }> };

export const POST = route<Context>(async (request, { params }) => {
  const actor = await requireApiUser(request, ADMIN_ROLES);
  const { id, versionId } = await params;
  return json({ version: await activateManner(actor, id, versionId, requestMeta(request.headers)) });
});
