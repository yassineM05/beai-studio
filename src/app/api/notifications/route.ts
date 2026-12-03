import { z } from "zod";
import { json, requireApiUser, route } from "@/server/http";
import { listNotifications, markNotificationsRead } from "@/server/notifications";

export const GET = route(async (request) => {
  const user = await requireApiUser(request);
  return json(await listNotifications(user));
});

const body = z.object({ ids: z.array(z.string().min(1)).max(100).optional() });

/** Marks the given notifications (or all of them) as read. */
export const POST = route(async (request) => {
  const user = await requireApiUser(request);
  const { ids } = body.parse(await request.json().catch(() => ({})));
  return json({ updated: await markNotificationsRead(user, ids) });
});
