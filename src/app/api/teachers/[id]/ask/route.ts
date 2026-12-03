import { z } from "zod";
import { json, ndjson, requireApiUser, route, type IdContext } from "@/server/http";
import { prepareStudentQuestion, streamAnswer } from "@/server/tutor/service";

const body = z.object({
  question: z.unknown(),
  conversationId: z.string().min(1).nullish(),
  /** false: text only, no synthesized speech. */
  speech: z.boolean().nullish(),
});

/**
 * A student asks a published teacher avatar. The answer streams as NDJSON:
 * `start`, then one `segment` per part of the answer (already clamped to the
 * teacher's MannerProfile), then `done` — or `error`.
 */
export const POST = route<IdContext>(async (request, { params }) => {
  const actor = await requireApiUser(request, ["STUDENT"]);
  const input = body.parse(await request.json().catch(() => ({})));
  const prepared = await prepareStudentQuestion(actor, (await params).id, input);
  return ndjson(streamAnswer(prepared, request.signal));
});

export const GET = route(async () => json({ error: { code: "method", message: "Utilisez POST." } }, 405));
