import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Plus, ShieldCheck, UsersRound, Workflow } from "lucide-react";
import { PageContainer, PageHeader } from "@/components/layout/page";
import { Button } from "@/components/ui/button";
import { formatDateTime } from "@/lib/format";
import { AUDIT_ACTION } from "@/lib/labels";
import { adminTeacherScope, ADMIN_ROLES } from "@/server/auth/permissions";
import { requirePageUser } from "@/server/auth/session";
import { db } from "@/server/db";

export const metadata: Metadata = { title: "Tableau de bord" };

export default async function AdminHome() {
  const user = await requirePageUser(ADMIN_ROLES);
  const scope = adminTeacherScope(user);
  const auditScope = user.role === "PLATFORM_ADMIN" ? {} : { schoolId: user.schoolId ?? "__none__" };

  const [teachers, published, consents, queued, recent] = await Promise.all([
    db.teacher.count({ where: scope }),
    db.teacher.count({ where: { ...scope, status: "PUBLISHED" } }),
    db.consentRecord.count({ where: { status: "ACTIVE", teacher: scope } }),
    db.generationJob.count({ where: { status: { in: ["QUEUED", "RUNNING"] }, teacher: scope } }),
    db.auditLog.findMany({
      where: auditScope,
      orderBy: { createdAt: "desc" },
      take: 8,
      include: { actor: { select: { name: true } } },
    }),
  ]);

  const stats = [
    { label: "Professeurs", value: teachers, icon: UsersRound },
    { label: "Avatars publiés", value: published, icon: UsersRound },
    { label: "Consentements actifs", value: consents, icon: ShieldCheck },
    { label: "Traitements en file", value: queued, icon: Workflow },
  ];

  return (
    <PageContainer>
      <PageHeader
        title={`Bonjour ${user.name.split(" ")[0]}`}
        description="Créez les avatars de vos professeurs, suivez les consentements et les traitements."
        actions={
          <Button asChild>
            <Link href="/admin/professeurs/nouveau">
              <Plus /> Ajouter un professeur
            </Link>
          </Button>
        }
      />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {stats.map((s) => (
          <div key={s.label} className="border-line bg-surface rounded-xl border p-4 shadow-xs">
            <div className="text-fg-muted flex items-center gap-2 text-[13px]">
              <s.icon className="size-4" /> {s.label}
            </div>
            <div className="mt-2 text-2xl font-semibold tabular-nums">{s.value}</div>
          </div>
        ))}
      </div>

      <div className="border-line bg-surface mt-6 rounded-xl border shadow-xs">
        <div className="flex items-center justify-between px-5 pt-4 pb-2">
          <h2 className="text-sm font-semibold">Activité récente</h2>
          <Button asChild variant="link" size="sm">
            <Link href="/admin/audit">
              Journal complet <ArrowRight />
            </Link>
          </Button>
        </div>
        <ul className="divide-line divide-y">
          {recent.length === 0 && <li className="text-fg-muted px-5 py-4 text-[13px]">Aucune activité.</li>}
          {recent.map((a) => (
            <li key={a.id} className="flex items-center justify-between gap-3 px-5 py-2.5 text-[13px]">
              <span>
                <span className="font-medium">{AUDIT_ACTION[a.action] ?? a.action}</span>
                <span className="text-fg-muted"> · {a.actor?.name ?? "Système"}</span>
              </span>
              <span className="text-fg-subtle shrink-0 text-xs">{formatDateTime(a.createdAt.toISOString())}</span>
            </li>
          ))}
        </ul>
      </div>
    </PageContainer>
  );
}
