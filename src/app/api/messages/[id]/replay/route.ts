import { ndjson, requireApiUser, route, type IdContext } from "@/server/http";
import { loadReplay, streamReplay } from "@/server/tutor/classroom";

/**
 * Replays one of the student's stored answers: the same segments, spoken again
 * (audio is never stored), streamed as NDJSON like the answer itself.
 */
export const GET = route<IdContext>(async (request, { params }) => {
  const actor = await requireApiUser(request, ["STUDENT"]);
  const replay = await loadReplay(actor, (await params).id);
  return ndjson(streamReplay(replay, request.signal));
});
