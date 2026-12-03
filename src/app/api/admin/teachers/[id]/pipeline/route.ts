import { ADMIN_ROLES } from "@/server/auth/permissions";
import { json, requireApiUser, route, type IdContext } from "@/server/http";
import { pipelineView } from "@/server/jobs/view";

/** Jobs, generated assets, worker state and publication checks (polled while jobs run). */
export const GET = route<IdContext>(async (request, { params }) => {
  const actor = await requireApiUser(request, ADMIN_ROLES);
  return json(await pipelineView(actor, (await params).id));
});
