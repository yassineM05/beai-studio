import { issueFileLink } from "@/server/files-access";
import { json, requireApiUser, route, type IdContext } from "@/server/http";

export const POST = route<IdContext>(async (request, { params }) => {
  const actor = await requireApiUser(request);
  const link = await issueFileLink(actor, (await params).id);
  return json({ url: link.url, expiresAt: link.expiresAt });
});
