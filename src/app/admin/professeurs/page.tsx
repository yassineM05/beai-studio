import type { Metadata } from "next";
import Link from "next/link";
import { Landmark, Plus, ShieldCheck, ShieldOff, UsersRound } from "lucide-react";
import { PageContainer, PageHeader } from "@/components/layout/page";
import { Button } from "@/components/ui/button";
import { Badge, EmptyState } from "@/components/ui/display";
import { formatRelative } from "@/lib/format";
import { TEACHER_KIND, TEACHER_STATUS } from "@/lib/labels";
import { ADMIN_ROLES } from "@/server/auth/permissions";
import { requirePageUser } from "@/server/auth/session";
import { teacherListView } from "@/server/teachers/view";

export const metadata: Metadata = { title: "Professeurs" };

export default async function TeachersPage() {
  const user = await requirePageUser(ADMIN_ROLES);
  const teachers = await teacherListView(user);
  const platform = user.role === "PLATFORM_ADMIN";

  return (
    <PageContainer>
      <PageHeader
        title="Professeurs"
        description="Avatars de professeurs réels (avec consentement) et figures historiques."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="secondary">
              <Link href="/admin/professeurs/nouveau?type=historique">
                <Landmark /> Figure historique
              </Link>
            </Button>
            <Button asChild>
              <Link href="/admin/professeurs/nouveau">
                <Plus /> Ajouter un professeur
              </Link>
            </Button>
          </div>
        }
      />
      {teachers.length === 0 ? (
        <EmptyState
          icon={<UsersRound />}
          title="Aucun professeur"
          description="Commencez par recueillir le consentement signé d'un professeur, puis ajoutez ses photos et sa voix."
          action={
            <Button asChild>
              <Link href="/admin/professeurs/nouveau">Ajouter un professeur</Link>
            </Button>
          }
        />
      ) : (
        <div className="border-line bg-surface overflow-x-auto rounded-xl border shadow-xs">
          <table className="w-full min-w-[640px] text-left text-[13.5px]">
            <thead className="text-fg-subtle border-line border-b text-xs">
              <tr>
                <th className="px-4 py-2.5 font-medium">Nom</th>
                {platform && <th className="px-4 py-2.5 font-medium">Établissement</th>}
                <th className="px-4 py-2.5 font-medium">Statut</th>
                <th className="px-4 py-2.5 font-medium">Consentement</th>
                <th className="px-4 py-2.5 font-medium">Fichiers</th>
                <th className="px-4 py-2.5 font-medium">Modifié</th>
              </tr>
            </thead>
            <tbody className="divide-line divide-y">
              {teachers.map((t) => (
                <tr key={t.id} className="hover:bg-surface-2/60 relative">
                  <td className="px-4 py-3">
                    <Link
                      href={`/admin/professeurs/${t.id}`}
                      className="font-medium after:absolute after:inset-0 hover:underline"
                    >
                      {t.honorific ? `${t.honorific} ` : ""}
                      {t.displayName}
                    </Link>
                    <div className="text-fg-subtle text-xs">
                      {TEACHER_KIND[t.kind]} · {t.subjects.join(", ")}
                    </div>
                  </td>
                  {platform && <td className="text-fg-muted px-4 py-3">{t.schoolName ?? "Toute la plateforme"}</td>}
                  <td className="px-4 py-3">
                    <Badge tone={TEACHER_STATUS[t.status]?.tone} dot>
                      {TEACHER_STATUS[t.status]?.label ?? t.status}
                    </Badge>
                  </td>
                  <td className="px-4 py-3">
                    {t.kind === "HISTORICAL" ? (
                      <span className="text-fg-subtle">Non requis</span>
                    ) : t.hasActiveConsent ? (
                      <span className="text-success-fg inline-flex items-center gap-1.5">
                        <ShieldCheck className="size-4" /> Actif
                      </span>
                    ) : (
                      <span className="text-fg-muted inline-flex items-center gap-1.5">
                        <ShieldOff className="size-4" /> {t.status === "CONSENT_WITHDRAWN" ? "Retiré" : "Manquant"}
                      </span>
                    )}
                  </td>
                  <td className="text-fg-muted px-4 py-3 tabular-nums">{t.fileCount}</td>
                  <td className="text-fg-muted px-4 py-3 whitespace-nowrap">{formatRelative(t.updatedAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </PageContainer>
  );
}
