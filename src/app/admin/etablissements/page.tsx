import type { Metadata } from "next";
import { PageContainer, PageHeader } from "@/components/layout/page";
import { SchoolsManager, type SchoolView } from "@/features/admin/schools";
import { listSchools } from "@/server/admin";
import { ADMIN_ROLES } from "@/server/auth/permissions";
import { requirePageUser } from "@/server/auth/session";

export const metadata: Metadata = { title: "Établissements" };

export default async function SchoolsPage() {
  const user = await requirePageUser(ADMIN_ROLES);
  const schools = await listSchools(user);
  const view: SchoolView[] = schools.map((s) => ({
    id: s.id,
    name: s.name,
    city: s.city,
    teacherCount: s._count.teachers,
    userCount: s._count.users,
    classes: s.classrooms.map((c) => ({
      id: c.id,
      name: c.name,
      level: c.level,
      joinCode: c.joinCode,
      students: c._count.enrollments,
      teachers: c._count.assignments,
    })),
  }));

  return (
    <PageContainer>
      <PageHeader
        title="Établissements"
        description="Classes et codes d'inscription des élèves. Un avatar de professeur réel n'est visible que dans son établissement."
      />
      <SchoolsManager schools={view} platform={user.role === "PLATFORM_ADMIN"} />
    </PageContainer>
  );
}
