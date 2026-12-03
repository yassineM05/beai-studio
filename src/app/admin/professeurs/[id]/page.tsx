import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { PageContainer } from "@/components/layout/page";
import { TeacherDetail } from "@/features/admin/teacher-detail";
import { ADMIN_ROLES } from "@/server/auth/permissions";
import { requirePageUser } from "@/server/auth/session";
import { classesOfSchool, teacherDetailOr404 } from "@/server/teachers/page-data";

export const metadata: Metadata = { title: "Fiche professeur" };

export default async function TeacherPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requirePageUser(ADMIN_ROLES);
  const view = await teacherDetailOr404(user, (await params).id);
  const classes = await classesOfSchool(view.teacher.schoolId);

  return (
    <PageContainer>
      <Link
        href="/admin/professeurs"
        className="text-fg-muted hover:text-fg mb-4 inline-flex items-center gap-1.5 text-sm"
      >
        <ArrowLeft className="size-4" /> Professeurs
      </Link>
      <TeacherDetail view={view} schoolClasses={classes} />
    </PageContainer>
  );
}
