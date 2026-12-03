import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CircleSlash } from "lucide-react";
import { PageContainer } from "@/components/layout/page";
import { EmptyState } from "@/components/ui/display";
import { Classroom } from "@/features/classroom/classroom";
import { requirePageUser } from "@/server/auth/session";
import { AppError } from "@/server/errors";
import { classroomView } from "@/server/tutor/classroom";

export const metadata: Metadata = { title: "Salle de classe" };

export default async function ClassroomPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requirePageUser(["STUDENT"]);
  let view;
  try {
    view = await classroomView(user, (await params).id);
  } catch (error) {
    if (error instanceof AppError && error.status === 404) notFound();
    if (error instanceof AppError && error.status === 409) {
      return (
        <PageContainer>
          <EmptyState
            icon={<CircleSlash />}
            title="Avatar indisponible"
            description={error.message}
            action={
              <Link href="/eleve" className="text-cobalt-fg text-sm underline-offset-4 hover:underline">
                Retour à mes professeurs
              </Link>
            }
          />
        </PageContainer>
      );
    }
    throw error;
  }
  return <Classroom view={view} />;
}
