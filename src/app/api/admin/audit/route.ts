import { listAuditLogs } from "@/server/admin";
import { ADMIN_ROLES } from "@/server/auth/permissions";
import { json, requireApiUser, route } from "@/server/http";

export const GET = route(async (request) => {
  const actor = await requireApiUser(request, ADMIN_ROLES);
  const query = Object.fromEntries(new URL(request.url).searchParams);
  const { items, nextCursor } = await listAuditLogs(actor, query);
  return json({
    items: items.map((a) => ({
      id: a.id,
      action: a.action,
      targetType: a.targetType,
      targetId: a.targetId,
      actorName: a.actor?.name ?? null,
      actorRole: a.actorRole,
      metadata: a.metadata,
      ipAddress: a.ipAddress,
      createdAt: a.createdAt.toISOString(),
    })),
    nextCursor,
  });
});
