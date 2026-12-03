import { requestMeta } from "@/server/audit";
import { ADMIN_ROLES } from "@/server/auth/permissions";
import { json, requireApiUser, route, type IdContext } from "@/server/http";
import { mannerEditorView, saveMannerDraft } from "@/server/manners/service";

export const GET = route<IdContext>(async (request, { params }) => {
  const actor = await requireApiUser(request, ADMIN_ROLES);
  return json(await mannerEditorView(actor, (await params).id));
});

/** Saves the edited profile as a draft (body: { baseId, data }). */
export const PUT = route<IdContext>(async (request, { params }) => {
  const actor = await requireApiUser(request, ADMIN_ROLES);
  const version = await saveMannerDraft(actor, (await params).id, await request.json(), requestMeta(request.headers));
  return json({ version });
});
