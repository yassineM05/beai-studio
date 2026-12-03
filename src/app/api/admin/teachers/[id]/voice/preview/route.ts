import { ADMIN_ROLES } from "@/server/auth/permissions";
import { json, requireApiUser, route, type IdContext } from "@/server/http";
import { previewLibraryVoice } from "@/server/teachers/voice";

// A sample sentence in a library voice ({ voiceId }), watermarked; nothing is stored.

export const POST = route<IdContext>(async (request, { params }) => {
  const actor = await requireApiUser(request, ADMIN_ROLES);
  const body: unknown = await request.json().catch(() => null);
  return json(await previewLibraryVoice(actor, (await params).id, body, request.signal));
});
