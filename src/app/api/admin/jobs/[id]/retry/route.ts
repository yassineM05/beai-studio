import { requestMeta } from "@/server/audit";
import { ADMIN_ROLES } from "@/server/auth/permissions";
import { json, requireApiUser, route, type IdContext } from "@/server/http";
import { retryJob } from "@/server/jobs/admin";
import { jobDto } from "@/server/teachers/dto";

export const POST = route<IdContext>(async (request, { params }) => {
  const actor = await requireApiUser(request, ADMIN_ROLES);
  const job = await retryJob(actor, (await params).id, requestMeta(request.headers));
  return json({ job: jobDto(job) }, 202);
});
