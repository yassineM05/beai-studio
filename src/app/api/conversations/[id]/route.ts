import { json, requireApiUser, route, type IdContext } from "@/server/http";
import { conversationMessages, deleteConversation } from "@/server/tutor/classroom";

/** One of the student's own conversations, questions and answers in order. */
export const GET = route<IdContext>(async (request, { params }) => {
  const actor = await requireApiUser(request, ["STUDENT"]);
  return json(await conversationMessages(actor, (await params).id));
});

/** The student deletes their conversation. */
export const DELETE = route<IdContext>(async (request, { params }) => {
  const actor = await requireApiUser(request, ["STUDENT"]);
  await deleteConversation(actor, (await params).id);
  return json({ ok: true });
});
