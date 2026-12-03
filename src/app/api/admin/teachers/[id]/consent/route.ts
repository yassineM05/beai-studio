import { requestMeta } from "@/server/audit";
import { ADMIN_ROLES } from "@/server/auth/permissions";
import { json, requireApiUser, route, type IdContext } from "@/server/http";
import { recordConsent } from "@/server/teachers/consent";
import { consentDto } from "@/server/teachers/dto";

export const POST = route<IdContext>(async (request, { params }) => {
  const actor = await requireApiUser(request, ADMIN_ROLES);
  const consent = await recordConsent(
    actor,
    (await params).id,
    await request.json(),
    requestMeta(request.headers),
  );
  return json({ consent: consentDto(consent) }, 201);
});
