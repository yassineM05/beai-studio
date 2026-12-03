import { json, requireApiUser, route, type IdContext } from "@/server/http";
import { transcribeQuestion } from "@/server/tutor/classroom";

/**
 * A spoken question (the raw recording as the request body, 60 s and 10 MB at
 * most) → its transcription, for the student to check before sending. The
 * recording is deleted as soon as it is transcribed.
 */
export const POST = route<IdContext>(async (request, { params }) => {
  const actor = await requireApiUser(request, ["STUDENT"]);
  return json(await transcribeQuestion(actor, (await params).id, request.body, request.signal));
});
