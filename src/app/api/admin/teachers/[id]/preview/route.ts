import { z } from "zod";
import { mannerProfileSchema } from "@/lib/ai/manner-profile";
import { ADMIN_ROLES } from "@/server/auth/permissions";
import { ndjson, requireApiUser, route, type IdContext } from "@/server/http";
import { preparePreview, streamAnswer } from "@/server/tutor/service";

const body = z.object({ question: z.unknown(), manner: mannerProfileSchema.nullish() });

/** "Tester l'avatar": same pipeline as students, with the profile being edited; nothing is stored. */
export const POST = route<IdContext>(async (request, { params }) => {
  const actor = await requireApiUser(request, ADMIN_ROLES);
  const input = body.parse(await request.json().catch(() => ({})));
  const prepared = await preparePreview(actor, (await params).id, input);
  return ndjson(streamAnswer(prepared, request.signal));
});
