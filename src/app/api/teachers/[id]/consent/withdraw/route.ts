import { requestMeta } from "@/server/audit";
import { json, requireApiUser, route, type IdContext } from "@/server/http";
import { withdrawConsent } from "@/server/teachers/consent";

// Admins of the teacher's school, or the teacher themself.
export const POST = route<IdContext>(async (request, { params }) => {
  const actor = await requireApiUser(request);
  const report = await withdrawConsent(
    actor,
    (await params).id,
    await request.json(),
    requestMeta(request.headers),
  );
  return json({ report });
});
