import { requestMeta } from "@/server/audit";
import { ADMIN_ROLES } from "@/server/auth/permissions";
import { json, requireApiUser, route, type IdContext } from "@/server/http";
import { chooseLibraryVoice, voiceChoiceView } from "@/server/teachers/voice";

// Library voice of a historical figure: the list and the current choice (GET),
// a new choice (PUT { voiceId }).

export const GET = route<IdContext>(async (request, { params }) => {
  const actor = await requireApiUser(request, ADMIN_ROLES);
  return json(await voiceChoiceView(actor, (await params).id, request.signal));
});

export const PUT = route<IdContext>(async (request, { params }) => {
  const actor = await requireApiUser(request, ADMIN_ROLES);
  const body: unknown = await request.json().catch(() => null);
  return json(await chooseLibraryVoice(actor, (await params).id, body, requestMeta(request.headers)));
});
