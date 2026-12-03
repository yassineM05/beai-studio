import { json, requireApiUser, route, type IdContext } from "@/server/http";
import { greeting } from "@/server/tutor/classroom";

/**
 * The greeting said when a student enters the classroom: the avatar presents
 * itself as an AI. Text built by the server, spoken with the avatar's voice.
 */
export const GET = route<IdContext>(async (request, { params }) => {
  const actor = await requireApiUser(request, ["STUDENT"]);
  return json(await greeting(actor, (await params).id, request.signal));
});
