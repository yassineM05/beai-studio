import { requestMeta } from "@/server/audit";
import { ADMIN_ROLES } from "@/server/auth/permissions";
import { json, requireApiUser, route, type IdContext } from "@/server/http";
import { jobDto } from "@/server/teachers/dto";
import { requestGeneration } from "@/server/teachers/generation";

export const POST = route<IdContext>(async (request, { params }) => {
  const actor = await requireApiUser(request, ADMIN_ROLES);
  // Optional body { manners: "generate" | "manual" } (historical figures).
  const body = (await request.json().catch(() => undefined)) as Parameters<typeof requestGeneration>[3];
  const jobs = await requestGeneration(actor, (await params).id, requestMeta(request.headers), body ?? undefined);
  return json({ jobs: jobs.map(jobDto) }, 202);
});
