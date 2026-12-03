import type { Metadata } from "next";
import { Suspense } from "react";
import { PageContainer, PageHeader } from "@/components/layout/page";
import { AuditLog } from "@/features/admin/audit-log";
import { listAuditLogs } from "@/server/admin";
import { ADMIN_ROLES } from "@/server/auth/permissions";
import { requirePageUser } from "@/server/auth/session";

export const metadata: Metadata = { title: "Journal d'audit" };

export default async function AuditPage({
  searchParams,
}: {
  searchParams: Promise<{ action?: string; cible?: string }>;
}) {
  const user = await requirePageUser(ADMIN_ROLES);
  const { action, cible } = await searchParams;
  const { items, nextCursor } = await listAuditLogs(user, { action, targetId: cible });

  return (
    <PageContainer>
      <PageHeader
        title="Journal d'audit"
        description="Toutes les actions sensibles : consentements, fichiers biométriques consultés, générations, suppressions. Ce journal n'est jamais modifié."
      />
      <Suspense>
        <AuditLog
          initial={items.map((a) => ({
            id: a.id,
            action: a.action,
            targetType: a.targetType,
            targetId: a.targetId,
            actorName: a.actor?.name ?? null,
            actorRole: a.actorRole,
            metadata: a.metadata,
            ipAddress: a.ipAddress,
            createdAt: a.createdAt.toISOString(),
          }))}
          nextCursor={nextCursor}
        />
      </Suspense>
    </PageContainer>
  );
}
