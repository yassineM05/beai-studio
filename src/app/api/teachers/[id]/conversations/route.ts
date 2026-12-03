import { json, requireApiUser, route, type IdContext } from "@/server/http";
import { listConversations } from "@/server/tutor/classroom";

/** The student's conversations with this teacher's avatar, most recent first. */
export const GET = route<IdContext>(async (request, { params }) => {
  const actor = await requireApiUser(request, ["STUDENT"]);
  return json({ conversations: await listConversations(actor, (await params).id) });
});
