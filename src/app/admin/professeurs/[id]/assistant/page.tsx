import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ArrowLeft } from "lucide-react";
import { PageContainer, PageHeader } from "@/components/layout/page";
import { HistoricalWizard } from "@/features/admin/historical-wizard";
import { TeacherWizard } from "@/features/admin/wizard";
import { ADMIN_ROLES } from "@/server/auth/permissions";
import { requirePageUser } from "@/server/auth/session";
import { deName } from "@/lib/format";
import { env } from "@/server/env";
import { effectiveUploadRules } from "@/server/teachers/files";
import { teacherDetailOr404 } from "@/server/teachers/page-data";

export const metadata: Metadata = { title: "Configuration de l'avatar" };

export default async function TeacherWizardPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requirePageUser(ADMIN_ROLES);
  const view = await teacherDetailOr404(user, (await params).id);
  const name = `${view.teacher.honorific ? `${view.teacher.honorific} ` : ""}${view.teacher.displayName}`;

  return (
    <PageContainer>
      <Link
        href={`/admin/professeurs/${view.teacher.id}`}
        className="text-fg-muted hover:text-fg mb-4 inline-flex items-center gap-1.5 text-sm"
      >
        <ArrowLeft className="size-4" /> {name}
      </Link>
      <PageHeader
        title={`Avatar ${deName(name)}`}
        description={
          view.teacher.kind === "HISTORICAL"
            ? "Personnage reconstitué par IA : un portrait de référence, une voix de synthèse choisie dans la bibliothèque, et des manières tirées de ses sources ou rédigées par vous."
            : "Chaque fichier est vérifié (format réel, taille, durée) puis chiffré dès réception."
        }
      />
      <Suspense>
        {view.teacher.kind === "HISTORICAL" ? (
          <HistoricalWizard view={view} rules={effectiveUploadRules()} />
        ) : (
          <TeacherWizard
            view={view}
            rules={effectiveUploadRules()}
            deleteRawVideo={env().DELETE_RAW_VIDEO_AFTER_EXTRACTION}
          />
        )}
      </Suspense>
    </PageContainer>
  );
}
