import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, Landmark, ShieldCheck } from "lucide-react";
import { PageContainer, PageHeader } from "@/components/layout/page";
import { HistoricalIdentityForm } from "@/features/admin/historical-form";
import { TeacherIdentityForm } from "@/features/admin/teacher-form";
import { ADMIN_ROLES } from "@/server/auth/permissions";
import { requirePageUser } from "@/server/auth/session";
import { db } from "@/server/db";

export const metadata: Metadata = { title: "Nouveau professeur" };

export default async function NewTeacherPage({ searchParams }: { searchParams: Promise<{ type?: string }> }) {
  const user = await requirePageUser(ADMIN_ROLES);
  const platform = user.role === "PLATFORM_ADMIN";
  const historical = (await searchParams).type === "historique";
  const schools = platform
    ? await db.school.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } })
    : [];

  return (
    <PageContainer className="max-w-[760px]">
      <Link
        href="/admin/professeurs"
        className="text-fg-muted hover:text-fg mb-4 inline-flex items-center gap-1.5 text-sm"
      >
        <ArrowLeft className="size-4" /> Professeurs
      </Link>
      {historical ? (
        <>
          <PageHeader
            title="Nouvelle figure historique"
            description="Étape 1 sur 6 : l'identité et les sources. Viendront ensuite le portrait, la voix, les manières et les supports."
          />
          <div className="border-ember/25 bg-ember-soft/60 text-fg mb-6 flex gap-3 rounded-xl border p-4 text-[13px]">
            <Landmark className="text-ember-fg mt-0.5 size-4 shrink-0" />
            <p>
              Un personnage reconstitué par IA : les élèves le voient toujours avec le bandeau « Personnage
              reconstitué par IA », et ses réponses signalent ce que la science a appris depuis son époque.
            </p>
          </div>
          <div className="border-line bg-surface rounded-xl border p-5 shadow-xs">
            <HistoricalIdentityForm schools={schools} platform={platform} />
          </div>
        </>
      ) : (
        <>
          <PageHeader
            title="Nouveau professeur"
            description="Étape 1 sur 7 : l'identité. Viendront ensuite le consentement signé, les photos, la voix, la vidéo et les supports."
          />
          <div className="border-cobalt/25 bg-cobalt-soft/60 text-fg mb-6 flex gap-3 rounded-xl border p-4 text-[13px]">
            <ShieldCheck className="text-cobalt-fg mt-0.5 size-4 shrink-0" />
            <p>
              Avant de commencer, assurez-vous que le professeur a lu et signé le formulaire de consentement.
              Vous pourrez l&apos;imprimer à l&apos;étape suivante.
            </p>
          </div>
          <div className="border-line bg-surface rounded-xl border p-5 shadow-xs">
            <TeacherIdentityForm schools={schools} needsSchool={platform} />
          </div>
        </>
      )}
    </PageContainer>
  );
}
